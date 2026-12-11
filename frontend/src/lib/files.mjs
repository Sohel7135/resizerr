export const ext = file => file.name.split('.').pop().toLowerCase();
export const allowed = ['pdf','docx','xlsx','pptx','jpg','jpeg','png','html','htm'];
export const limit = 40*1024*1024;
export const bytes = value => value < 1024 ? value+' B' : value < 1024*1024
  ? (value/1024).toFixed(1)+' KB' : (value/(1024*1024)).toFixed(1)+' MB';
export function download(blob,name) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
