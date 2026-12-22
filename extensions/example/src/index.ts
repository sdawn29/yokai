import type { ExtensionModule } from '@yokai/sdk';
import { registerBlocks } from './blocks';
import { registerBrowse } from './browse';

const extension: ExtensionModule = {
  activate({ commands, views, tools, log }) {
    let count = 0;
    registerBlocks(views);
    registerBrowse(views);
    commands.register('example.hello.greet', ({ signal }) => {
      signal.throwIfAborted();
      count += 1;
      return { message: `Hello from Yokai! Greeting ${count}.` };
    });
    views.register('example.hello.panel', () => ({
      blocks: [
        { type: 'text', text: `Greetings sent: ${count}` },
        { type: 'command', commandId: 'example.hello.greet', label: 'Say hello' },
      ],
    }));
    tools.register('example.hello.echo', (input, { signal }) => {
      signal.throwIfAborted();
      if (input === null || typeof input !== 'object' || Array.isArray(input) || typeof input.text !== 'string') {
        throw new TypeError('Expected a text property');
      }
      return { echo: input.text };
    });
    log('Hello Yokai activated.');
  },
};

export = extension;
