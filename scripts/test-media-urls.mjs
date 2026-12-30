import assert from 'node:assert/strict';
import test from 'node:test';
import {lessonVideoEmbed} from '../app/media-urls.ts';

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
