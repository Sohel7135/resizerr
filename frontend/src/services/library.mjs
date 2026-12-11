import { app } from '../app.module.mjs';

app.factory('library', ($q) => {
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('resizerr-workspace', 2);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const docs = db.objectStoreNames.contains('documents')
        ? request.transaction.objectStore('documents')
        : db.createObjectStore('documents', { keyPath: 'id' });
      const blobs = db.objectStoreNames.contains('blobs')
        ? request.transaction.objectStore('blobs')
        : db.createObjectStore('blobs', { keyPath: 'id' });
      if (event.oldVersion > 0 && event.oldVersion < 2) {
        docs.openCursor().onsuccess = (cursorEvent) => {
          const cursor = cursorEvent.target.result;
          if (!cursor) return;
          const record = cursor.value;
          if (record.blob) {
            blobs.put({ id: record.id, blob: record.blob });
            const { blob, ...meta } = record;
            meta.size = meta.size ?? blob.size;
            meta.mime = meta.mime || blob.type || '';
            cursor.update(meta);
          }
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  function use(stores, mode, callback) {
    return $q.when(database.then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      const done = callback(tx);
      if (done && typeof done === 'object' && 'onsuccess' in done) {
        done.onsuccess = () => { result = done.result; };
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || done?.error);
    })));
  }

  return {
    list: () => use(['documents'], 'readonly', tx => tx.objectStore('documents').getAll())
      .then(values => values.map(item => ({ ...item, size: item.size ?? item.blob?.size ?? 0 }))
        .sort((a, b) => b.date - a.date)),
    get: (id) => use(['blobs', 'documents'], 'readonly', tx => {
      const req = tx.objectStore('blobs').get(id);
      return req;
    }).then(entry => entry?.blob || use(['documents'], 'readonly', tx => tx.objectStore('documents').get(id))
      .then(doc => doc?.blob || null)),
    add: (blob, name, type, tool) => {
      const id = crypto.randomUUID();
      const meta = { id, name, size: blob.size, mime: blob.type || '', type, tool, date: Date.now() };
      return use(['documents', 'blobs'], 'readwrite', tx => {
        tx.objectStore('documents').put(meta);
        tx.objectStore('blobs').put({ id, blob });
      }).then(() => meta);
    },
    remove: (id) => use(['documents', 'blobs'], 'readwrite', tx => {
      tx.objectStore('documents').delete(id);
      tx.objectStore('blobs').delete(id);
    })
  };
});
