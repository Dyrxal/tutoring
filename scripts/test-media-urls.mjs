import assert from 'node:assert/strict';
import test from 'node:test';
import {formatVideoTime,lessonVideo,lessonVideoEmbed,parseVideoTime,saveLessonVideoLink} from '../app/media-urls.ts';

const video = 'AtPS0pWthEo';
const embed = 'https://www.youtube-nocookie.com/embed/' + video;

test('lesson embeds retain the start time from YouTube share and embed links', () => {
  assert.equal(lessonVideoEmbed('https://www.youtube.com/watch?v=' + video + '&t=90s'), embed + '?start=90');
  assert.equal(lessonVideoEmbed('https://youtu.be/' + video + '?t=1m30s'), embed + '?start=90');
  assert.equal(lessonVideoEmbed('https://youtu.be/' + video + '#t=90'), embed + '?start=90');
  assert.equal(lessonVideoEmbed(embed + '?start=90'), embed + '?start=90');
});

test('lesson embeds ignore unrelated playback parameters and invalid timestamps', () => {
  assert.equal(lessonVideoEmbed('https://youtu.be/' + video + '?t=-10&autoplay=1'), embed);
  assert.equal(lessonVideoEmbed('https://youtu.be/' + video + '?t=999999999999999999'), embed);
  assert.equal(lessonVideoEmbed('https://vimeo.com/123'), 'https://player.vimeo.com/video/123');
  assert.equal(lessonVideoEmbed('https://youtube.com.example.org/watch?v=' + video), null);
});

test('recommended stop and note round-trip without limiting YouTube playback', () => {
  const source = 'https://youtu.be/' + video + '?t=1m&end=90';
  const saved = saveLessonVideoLink(source, 130, 610, 'Use the written example for roots.');
  const details = lessonVideo(saved);
  assert.equal(details.start, 130);
  assert.equal(details.stop, 610);
  assert.equal(details.note, 'Use the written example for roots.');
  assert.equal(details.embed, embed + '?start=130');
  assert.doesNotMatch(details.link, /lms-(stop|note)/);
  assert.equal(lessonVideo(saveLessonVideoLink(saved, null, null, '')).embed, embed);
  assert.equal(lessonVideo(saveLessonVideoLink(saved, null, null, '')).stop, null);
  assert.equal(lessonVideo(saveLessonVideoLink(saved, null, null, '')).note, '');
});

test('watch time fields support minutes and hours and reject malformed times', () => {
  assert.equal(parseVideoTime('2:10'), 130);
  assert.equal(parseVideoTime('1:02:10'), 3730);
  assert.equal(formatVideoTime(3730), '1:02:10');
  assert.equal(parseVideoTime('02:99'), null);
  assert.equal(parseVideoTime('-10'), null);
  assert.equal(parseVideoTime(''), null);
});
