import { app } from '../app.module.mjs';

app.factory('processor',() => ({
  run(tool,files,settings,asset,progress) {
    const data = new FormData();
    files.forEach(file => data.append('files',file,file.name));
    if (asset) data.append('asset',asset,asset.name);
    data.set('settings',JSON.stringify(settings));
    const xhr = new XMLHttpRequest();
    const promise = new Promise((resolve,reject) => {
      xhr.open('POST','/api/tools/'+tool);
      xhr.responseType = 'blob';
      xhr.timeout = 140000;
      xhr.upload.onprogress = event => { if (event.lengthComputable) progress(Math.min(98,Math.round(event.loaded/event.total*100)),false); };
      xhr.upload.onload = () => progress(100,true);
      xhr.onload = async () => {
        if (xhr.status !== 200) {
          let error = 'Processing failed.', code = '';
          try {
            const parsed = JSON.parse(await xhr.response.text());
            error = parsed.error || error;
            code = parsed.code || '';
          } catch {}
          return reject(Object.assign(new Error(error), { code }));
        }
        const filename = xhr.getResponseHeader('Content-Disposition')?.match(/filename=(?:"([^"]+)"|([^;]+))/i);
        const name = filename?.[1] || filename?.[2]?.trim() || 'resizerr-output';
        resolve({blob:xhr.response,name,previous:Number(xhr.getResponseHeader('X-Original-Bytes')),current:Number(xhr.getResponseHeader('X-Result-Bytes'))});
      };
      xhr.onerror = xhr.ontimeout = () => reject(new Error('Connection interrupted. Try again.'));
      xhr.onabort = () => reject(new Error('Processing cancelled.'));
      xhr.send(data);
    });
    return {promise,cancel:() => xhr.abort()};
  }
}));
