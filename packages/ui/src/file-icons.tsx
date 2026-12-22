import catppuccin from '@iconify-json/catppuccin/icons.json';

/** Whole file names that say more than their ending does. Compared in lower case. */
const byName: Record<string, string> = {
  'package.json': 'package-json', 'package-lock.json': 'npm-lock', 'pnpm-lock.yaml': 'pnpm-lock', 'pnpm-workspace.yaml': 'pnpm',
  'yarn.lock': 'yarn-lock', 'bun.lock': 'bun-lock', 'bun.lockb': 'bun-lock', 'deno.json': 'deno', 'deno.lock': 'deno-lock',
  'cargo.toml': 'cargo', 'cargo.lock': 'cargo-lock', 'go.mod': 'go-mod', 'gemfile': 'ruby-gem', 'gemfile.lock': 'ruby-gem-lock',
  '.gitignore': 'git', '.gitattributes': 'git', '.gitmodules': 'git', '.editorconfig': 'editorconfig', '.npmrc': 'npm',
  '.npmignore': 'npm-ignore', '.dockerignore': 'docker-ignore', 'dockerfile': 'docker', 'makefile': 'makefile',
  'cmakelists.txt': 'cmake', 'codeowners': 'codeowners', '.eslintignore': 'eslint-ignore', '.prettierrc': 'prettier',
  '.prettierignore': 'prettier-ignore', '.babelrc': 'babel', 'jsconfig.json': 'javascript-config',
};

/** Name patterns, tried in order before the ending. */
const byPattern: [RegExp, string][] = [
  [/^readme(\.|$)/, 'readme'], [/^licen[sc]e(\.|$)/, 'license'], [/^changelog(\.|$)/, 'changelog'],
  [/^contributing(\.|$)/, 'contributing'], [/^security\.md$/, 'security'], [/^code_of_conduct(\.|$)/, 'code-of-conduct'],
  [/^\.env(\.|$)/, 'env'], [/^tsconfig(\..+)?\.json$/, 'typescript-config'], [/^docker-compose(\..+)?\.ya?ml$/, 'docker-compose'],
  [/^eslint\.config\./, 'eslint'], [/^prettier\.config\./, 'prettier'], [/^vite\.config\./, 'vite'], [/^vitest\.config\./, 'vitest'],
  [/^tailwind\.config\./, 'tailwind'], [/^webpack\.config\./, 'webpack'], [/\.d\.[cm]?ts$/, 'typescript-def'],
  [/\.(test|spec)\.[cm]?tsx?$/, 'typescript-test'], [/\.(test|spec)\.[cm]?jsx?$/, 'javascript-test'],
  [/\.js\.map$/, 'javascript-map'], [/\.css\.map$/, 'css-map'],
];

const extensions: [string, string][] = [
  ['ts mts cts', 'typescript'], ['tsx', 'typescript-react'], ['js mjs cjs', 'javascript'], ['jsx', 'javascript-react'],
  ['json jsonc json5', 'json'], ['md markdown', 'markdown'], ['mmd mermaid', 'mermaid'], ['mdx', 'markdown-mdx'], ['html htm', 'html'], ['css', 'css'],
  ['scss sass', 'sass'], ['less', 'less'], ['svg', 'svg'], ['png jpg jpeg gif webp avif bmp ico icns', 'image'],
  ['mp4 mov webm mkv', 'video'], ['mp3 wav ogg flac m4a', 'audio'], ['pdf', 'pdf'], ['zip gz tgz tar rar 7z', 'zip'],
  ['py', 'python'], ['rs', 'rust'], ['go', 'go'], ['java', 'java'], ['kt kts', 'kotlin'], ['swift', 'swift'], ['c', 'c'],
  ['h', 'c-header'], ['cpp cc cxx', 'cpp'], ['hpp hh', 'cpp-header'], ['cs', 'csharp'], ['rb', 'ruby'], ['php', 'php'],
  ['sh zsh bash fish', 'bash'], ['ps1', 'powershell'], ['bat cmd', 'batch'], ['yaml yml', 'yaml'], ['toml', 'toml'],
  ['xml plist', 'xml'], ['sql db sqlite', 'database'], ['graphql gql', 'graphql'], ['proto', 'proto'], ['lua', 'lua'],
  ['dart', 'dart'], ['ex exs', 'elixir'], ['erl', 'erlang'], ['hs', 'haskell'], ['scala', 'scala'], ['clj cljs', 'clojure'],
  ['vue', 'vue'], ['svelte', 'svelte'], ['astro', 'astro'], ['tf tfvars', 'terraform'], ['txt', 'text'], ['log', 'log'],
  ['csv tsv', 'csv'], ['lock', 'lock'], ['woff woff2 ttf otf', 'font'], ['pem crt cer', 'certificate'], ['key pub', 'key'],
  ['exe', 'exe'], ['bin', 'binary'], ['wasm', 'web-assembly'], ['zig', 'zig'], ['nix', 'nix'], ['r', 'r'], ['pl pm', 'perl'],
  ['ml mli', 'ocaml'], ['ini conf cfg', 'config'], ['diff patch', 'diff'], ['ipynb', 'jupyter'], ['prisma', 'prisma'],
];
const byExtension = new Map(extensions.flatMap(([endings, icon]) => endings.split(' ').map((ending) => [ending, icon])));

const folders: Record<string, string> = {
  src: 'src', source: 'src', test: 'tests', tests: 'tests', __tests__: 'tests', docs: 'docs', dist: 'dist', build: 'dist',
  out: 'dist', node_modules: 'node', '.git': 'git', '.github': 'github', '.gitlab': 'gitlab', '.vscode': 'vscode',
  '.husky': 'husky', public: 'public', assets: 'assets', images: 'images', img: 'images', scripts: 'scripts',
  components: 'components', lib: 'lib', config: 'config', styles: 'styles', hooks: 'hooks', types: 'types', utils: 'utils',
  server: 'server', client: 'client', shared: 'shared', core: 'core', packages: 'packages', views: 'views', routes: 'routes',
  mocks: 'mocks', examples: 'examples', fonts: 'fonts', locales: 'locales', plugins: 'plugins', coverage: 'coverage',
  database: 'database', db: 'database', api: 'api', app: 'app', apps: 'app', templates: 'templates', themes: 'themes',
  workflows: 'workflows', security: 'security', temp: 'temp', tmp: 'temp',
};

const baseName = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1).toLowerCase();

function fileIcon(path: string) {
  const name = baseName(path);
  return byName[name] ?? byPattern.find(([pattern]) => pattern.test(name))?.[1]
    ?? byExtension.get(name.slice(name.lastIndexOf('.') + 1)) ?? 'file';
}

const icons: Record<string, { body: string }> = catppuccin.icons;

/** The markup comes only from the pinned icon package; a path chooses an entry and never becomes part of it. */
function Glyph({ icon, size = 16, className }: { icon: string; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" data-file-icon={icon}
    className={`shrink-0 ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: icons[icon]!.body }} />;
}

/** A Catppuccin icon for the file at `path`, by its name or ending. */
export function FileTypeIcon({ path, ...props }: { path: string; size?: number; className?: string }) {
  return <Glyph icon={fileIcon(path)} {...props} />;
}

export function FolderTypeIcon({ path, open, ...props }: { path: string; open?: boolean; size?: number; className?: string }) {
  const kind = folders[baseName(path)];
  return <Glyph icon={`folder${kind ? `-${kind}` : ''}${open ? '-open' : ''}`} {...props} />;
}
