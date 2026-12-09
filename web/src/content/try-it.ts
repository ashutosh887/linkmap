import type { TryWay } from './types';

const mcpConfig = `{
  "mcpServers": {
    "linkmap": {
      "command": "/Users/you/.local/bin/relate",
      "args": ["serve", "--mcp", "stdio", "--database", "/path/to/linkmap/linkmap.rl", "--read-only"]
    }
  }
}`;

export const tryItThreeWays = [
  {
    id: 'browser',
    title: 'In the browser',
    summary: 'Nothing to install. No company name is sent to a server.',
    steps: [
      { text: 'Open the page and type the start of a company name or its number.' },
      { text: 'Try 01544410 to see owners on the designation date.', command: '01544410' },
      { text: 'Read the memo and download it with its Cypher.' },
    ],
  },
  {
    id: 'cli',
    title: 'On the command line',
    summary: 'Clone the repo, fetch the store and print a memo.',
    steps: [
      { text: 'Install Relate.', command: 'curl -sSfL https://relatedb.ai/install.sh | bash' },
      { text: 'Clone the repo.', command: 'git clone git@github.com:ashutosh887/linkmap.git\ncd linkmap' },
      { text: 'Run setup. It checks relate and python3, downloads the store if it is missing, opens it and prints the memo.', command: './setup.sh 01544410' },
    ],
  },
  {
    id: 'mcp',
    title: 'With your own agent',
    summary: 'Give an MCP client the store, read-only, and install Relate\'s agent skill.',
    steps: [
      { text: 'Add the server to your MCP client. Use absolute paths.', command: mcpConfig },
      { text: 'Install the Relate skill into the coding agents it detects.', command: 'relate skill install' },
      { text: 'Ask: "Using linkmap.rl, who owned company 01544410 when JSC Russian Railways was designated, and when did that stake end?"' },
    ],
  },
] satisfies TryWay[];
