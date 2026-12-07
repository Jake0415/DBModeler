import { describe, expect, it } from 'vitest';
import { Hocuspocus } from '@hocuspocus/server';
import * as Y from 'yjs';
import { COLLAB_SERVICE } from '../src/index.js';

describe('@neodb/collab 앱 틀', () => {
  it('앱 진입점과 @hocuspocus/server · yjs를 가져온다', () => {
    expect(COLLAB_SERVICE).toBe('collab');
    expect(typeof Hocuspocus).toBe('function');
    const doc = new Y.Doc();
    doc.getMap('m').set('k', 1);
    expect(doc.getMap('m').get('k')).toBe(1);
  });
});
