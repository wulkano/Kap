import fs from 'fs';
import path from 'path';
import vm from 'vm';
import test from 'ava';
import React from 'react';
import dynamic from 'next/dynamic';
import ts from 'typescript';

const {renderToString} = require('react-dom/server');

const routes = ['_app.tsx', 'config.js', 'cropper.js', 'dialog.js', 'editor.tsx', 'exports.tsx', 'preferences.js'];

for (const route of routes) {
  test(`server import and render of ${route} never loads application modules`, t => {
    const filename = path.join(__dirname, '../renderer/pages', route);
    const {outputText} = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: {module: ts.ModuleKind.CommonJS, esModuleInterop: true}
    });
    const exported = {} as {default: React.ComponentType<any>};
    vm.runInNewContext(outputText, {
      exports: exported,
      require(name: string) {
        t.is(name, 'next/dynamic');
        if (name !== 'next/dynamic') {
          throw new Error(`Server loaded application dependency: ${name}`);
        }

        return dynamic;
      }
    }, {filename});
    t.is(renderToString(React.createElement(exported.default, {
      Component() {
        throw new Error('Server rendered the Electron application');
      },
      pageProps: {}
    })), '');
  });
}

test('only client webpack builds target the Electron renderer', t => {
  const configure = require('../renderer/next.config');
  for (const isServer of [true, false]) {
    const config = {target: isServer ? 'node' : 'web', module: {rules: []}};
    const result = configure({}).webpack(config, {isServer, defaultLoaders: {babel: 'babel-loader'}});
    t.is(result.target, isServer ? 'node' : 'electron-renderer');
    t.is(result.module.rules.length, 1);
  }
});

test('webpack customization still receives the selected target', t => {
  const configure = require('../renderer/next.config');
  const options = {isServer: true, defaultLoaders: {babel: 'babel-loader'}};
  const config = {target: 'node', module: {rules: []}};
  const replacement = {};
  const configured = configure({
    webpack(actual: typeof config, actualOptions: typeof options) {
      t.is(actual, config);
      t.is(actualOptions, options);
      t.is(actual.target, 'node');
      return replacement;
    }
  });
  t.is(configured.webpack(config, options), replacement);
});
