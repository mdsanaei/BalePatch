// Builds test/mock/vendor/react-chunk.js: React 19 (react, react/jsx-runtime, react-dom, react-dom/client, scheduler)
// as one rspack chunk, `(self.rspackChunkweb ||= []).push([[ids], {modules}])`, the way Bale's lib-react chunk arrives,
// so the mock's chat list is drawn by real React through the same chunk loading list-filter-main.js hooks.
//   node test/mock/build-react.js <a node_modules folder with react@19 and react-dom@19>
// The output is committed; rebuild only to change the React version. React is MIT licensed (notice kept in each file).
const fs = require('fs');
const path = require('path');
const nm = process.argv[2];
if (!nm) { console.error('usage: node test/mock/build-react.js <node_modules>'); process.exit(1); }
const FILES = {
  react: 'react/cjs/react.production.js',
  'react/jsx-runtime': 'react/cjs/react-jsx-runtime.production.js',
  'react-dom': 'react-dom/cjs/react-dom.production.js',
  'react-dom/client': 'react-dom/cjs/react-dom-client.production.js',
  scheduler: 'scheduler/cjs/scheduler.production.js',
};
const version = JSON.parse(fs.readFileSync(path.join(nm, 'react/package.json'), 'utf8')).version;
let out = `// React ${version} for the BalePatch mock, built by test/mock/build-react.js. MIT licensed, (c) Meta Platforms, Inc. and affiliates.\n`;
out += '(self.rspackChunkweb = self.rspackChunkweb || []).push([["mock-react"], {\n';
for (const [id, file] of Object.entries(FILES)) {
  const src = fs.readFileSync(path.join(nm, file), 'utf8');
  out += `${JSON.stringify(id)}: function (module, exports, require) { var process = { env: { NODE_ENV: "production" } };\n${src}\n},\n`;
}
out += '}]);\n';
fs.mkdirSync(path.join(__dirname, 'vendor'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'vendor', 'react-chunk.js'), out);
console.log('react', version, Math.round(out.length / 1024), 'KB');
