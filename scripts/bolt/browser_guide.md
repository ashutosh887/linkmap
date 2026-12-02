# Open linkmap.rl in Neo4j Browser

Relate serves the committed store over Bolt, and the hosted Neo4j Browser connects to it. The server is read-only and listens on 127.0.0.1 only, so query results go from your machine straight to your browser tab.

1. Serve the store read-only:

   ```sh
   relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
   ```

   Wait for `Bolt enabled on 127.0.0.1:7687.` (about 5 s).

2. Open <https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687>, type the password `linkmap` and press Connect. Choose `bolt://`, not `neo4j://`.

   Recent Chrome asks before an https page may reach `localhost` (Local Network Access). Allow it. The screenshots in `assets/readme/` were taken in Playwright Chromium with that check turned off (`scripts/bolt/browser_shots.mjs`).

3. Load the saved queries: in the Queries panel, press Upload and pick `scripts/bolt/linkmap_saved_queries.csv`. A LinkMap folder appears with 16 queries.

4. Run them:
   - Queries 1 to 3 draw the three cases as graphs: the chain behind 32 Dental Care (07387595), the OFAC 50% path to Robinbest (02873779), and the owner of CEVA Ground Logistics UK (01544410) on its UK designation date.
   - Queries 4 to 6 set `$number` to one of those companies. Then run any of queries 7 to 16. They are the same statements in `queries/` that the memo and the web page run.

Any company number from the register works: `:param number => '<number>'`.

Rebuild the CSV from `queries/` with `python3 scripts/bolt/browser_saved_queries.py`. Retake the README screenshots with `node scripts/bolt/browser_shots.mjs` and then `python3 scripts/bolt/optimise_png.py assets/readme/*.png`.
