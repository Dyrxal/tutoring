# Practice-test workflow check

Run this from the LMS checkout before releasing changes to practice tests. The check drives the LMS in three separate Chromium sessions and uses the repository's practice-test SQL on a disposable local Postgres database accessed through PostgREST.

## One-time setup

Install the LMS dependencies with `pnpm install --frozen-lockfile`. The check requires PostgreSQL 17, PostgREST 14.5, and Chromium. It uses `initdb`, `postgres`, and `postgrest` from `PATH` by default. Set `LMS_PG_BIN` to a PostgreSQL binary directory, `LMS_POSTGREST_BIN` to a PostgREST executable, and `CHROMIUM_PATH` to a Chromium executable if needed. The default Chromium path is `/usr/bin/chromium`.

On Linux x64, this is one way to install the required tools in a separate directory. Use the matching official PostgREST binary and system PostgreSQL on other platforms.

```sh
export LMS_TEST_TOOLS="$HOME/.local/share/notation-test-tools"
npm install --prefix "$LMS_TEST_TOOLS" \
  playwright@1.58.2 pg@8.16.3 @embedded-postgres/linux-x64@17.6.0-beta.15
curl -fL https://github.com/PostgREST/postgrest/releases/download/v14.5/postgrest-v14.5-linux-static-x86-64.tar.xz \
  -o "$LMS_TEST_TOOLS/postgrest.tar.xz"
tar -xJf "$LMS_TEST_TOOLS/postgrest.tar.xz" -C "$LMS_TEST_TOOLS"
export NODE_PATH="$LMS_TEST_TOOLS/node_modules"
export LMS_PG_BIN="$LMS_TEST_TOOLS/node_modules/@embedded-postgres/linux-x64/native/bin"
export LMS_POSTGREST_BIN="$LMS_TEST_TOOLS/postgrest"
```

## Run

Build the current preview candidate, then run the check. The same build can be checked repeatedly.

```sh
NEXT_PUBLIC_LMS_TARGET=preview pnpm build
pnpm test:practice-flow
```

Each run creates fresh records for a tutor, two students enrolled in the same course, and a two-part checkpoint. The tutor assigns the checkpoint to one student. That student reloads and resumes the same saved draft, submits it, and returns after the tutor records marks. The other student sees an empty library and receives zero rows when requesting the paper, assignment, and attempt directly. The command exits nonzero and names the failing step if an assertion fails.

Postgres, PostgREST, and the LMS preview listen on random loopback ports. The compiled preview's Supabase requests are intercepted, and other external browser requests are blocked. The runner issues fixture sign-in sessions in place of Supabase Auth. It checks the tutor email link without sending mail. It exercises PostgREST, row-level permissions, and practice-test migrations with the preview bootstrap and minimal Auth and Storage schemas. Hosted Auth, PDF delivery, and deployment are outside this check.

The runner closes browser and server processes and removes its database directory on completion or a test failure. It accepts no hosted URL or credentials.
