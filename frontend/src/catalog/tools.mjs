export const categories = [
  ['organize','Organize PDF','Organizar PDF','bi-files'],
  ['convert','Convert files','Convertir archivos','bi-arrow-left-right'],
  ['edit','Edit PDF','Editar PDF','bi-pencil-square'],
  ['secure','Secure PDF','Proteger PDF','bi-shield-lock'],
  ['scan','Scan & OCR','Escanear y OCR','bi-upc-scan']
].map(([id,name,es,icon]) => ({id,name,es,icon}));
const records = [
  ['merge','Merge PDF','Unir PDF','Combine multiple PDFs into one file.','Combina varios PDF en un archivo.','organize','bi-files','violet','pdf',true,{},'merge'],
  ['split','Split PDF','Dividir PDF','Separate a PDF into individual files.','Divide un PDF en archivos individuales.','organize','bi-scissors','coral','pdf',false,{ranges:''}],
  ['compress','Compress PDF','Comprimir PDF','Reduce file size while keeping your PDF clear.','Reduce el tamaño de un PDF.','organize','bi-arrows-collapse','green','pdf',false,{level:'medium'}],
  ['pdf-to-word','PDF to Word','PDF a Word','Turn PDF text into an editable Word document.','Convierte texto PDF en un documento Word editable.','convert','bi-file-earmark-word','blue','pdf'],
  ['images-to-pdf','JPG to PDF','JPG a PDF','Combine JPG and PNG images into a PDF.','Combina imágenes JPG y PNG en un PDF.','convert','bi-image','amber','jpg,jpeg,png',true,{},'images-to-pdf'],
  ['organize','Organize PDF','Organizar PDF','Reorder and rotate pages in your PDF.','Reordena y gira las páginas de tu PDF.','organize','bi-grid-3x3-gap','violet','pdf',false,{}],
  ['extract','Extract Pages','Extraer páginas','Save selected pages as a new PDF.','Guarda páginas seleccionadas en un nuevo PDF.','organize','bi-box-arrow-up-right','green','pdf',false,{pages:''}],
  ['remove','Remove Pages','Eliminar páginas','Delete pages you no longer need.','Elimina las páginas que ya no necesites.','organize','bi-file-earmark-minus','coral','pdf',false,{pages:''}],
  ['pdf-to-excel','PDF to Excel','PDF a Excel','Extract text columns into a worksheet per page.','Extrae columnas de texto en una hoja por página.','convert','bi-file-earmark-excel','green','pdf'],
  ['pdf-to-powerpoint','PDF to PowerPoint','PDF a PowerPoint','Place each PDF page on a slide as an image.','Coloca cada página del PDF como imagen en una diapositiva.','convert','bi-file-earmark-slides','coral','pdf'],
  ['pdf-to-jpg','PDF to JPG','PDF a JPG','Export PDF pages as JPG images.','Exporta páginas PDF como imágenes JPG.','convert','bi-image','amber','pdf'],
  ['pdf-to-pdfa','PDF to PDF/A','PDF a PDF/A','Create a PDF/A-2 archival copy.','Crea una copia de archivo PDF/A-2.','convert','bi-archive','violet','pdf'],
  ['word-to-pdf','Word to PDF','Word a PDF','Convert a DOCX file to PDF.','Convierte un archivo DOCX a PDF.','convert','bi-file-earmark-word','blue','docx',false,{},'office-to-pdf'],
  ['excel-to-pdf','Excel to PDF','Excel a PDF','Convert an XLSX workbook to PDF.','Convierte un libro XLSX a PDF.','convert','bi-file-earmark-excel','green','xlsx',false,{},'office-to-pdf'],
  ['powerpoint-to-pdf','PowerPoint to PDF','PowerPoint a PDF','Convert a PPTX presentation to PDF.','Convierte una presentación PPTX a PDF.','convert','bi-file-earmark-slides','coral','pptx',false,{},'office-to-pdf'],
  ['png-to-pdf','PNG to PDF','PNG a PDF','Combine PNG images into a PDF.','Combina imágenes PNG en un PDF.','convert','bi-image','amber','png',true,{},'images-to-pdf'],
  ['html-to-pdf','HTML to PDF','HTML a PDF','Convert a local HTML file to PDF.','Convierte un archivo HTML local a PDF.','convert','bi-filetype-html','violet','html,htm',false,{},'office-to-pdf'],
  ['edit','Edit PDF','Editar PDF','Add or replace text, highlight, and draw.','Añade o reemplaza texto, resalta y dibuja.','edit','bi-pencil-square','blue','pdf',false,{mode:'text',page:1,x:10,y:10,width:55,height:12,fontSize:14,text:''}],
  ['page-numbers','Page Numbers','Numerar páginas','Number the pages with a position and style.','Numera las páginas con posición y estilo propios.','edit','bi-list-ol','violet','pdf',false,{position:'bottom-center',style:'plain',fontSize:12,start:1}],
  ['watermark','Watermark PDF','Marca de agua','Add a text or image watermark.','Añade una marca de agua de texto o imagen.','edit','bi-droplet','blue','pdf',false,{mode:'text',text:'CONFIDENTIAL',opacity:35}],
  ['crop','Crop PDF','Recortar PDF','Set the visible area of selected pages.','Define el área visible de páginas seleccionadas.','edit','bi-crop','coral','pdf',false,{pages:'',x:5,y:5,width:90,height:90}],
  ['protect','Protect PDF','Proteger PDF','Set a password and document permissions.','Configura contraseña y permisos de documento.','secure','bi-lock','violet','pdf',false,{password:'',ownerPassword:'',print:true,modify:true,copy:true}],
  ['unlock','Unlock PDF','Desbloquear PDF','Remove encryption using the file password.','Quita el cifrado con la contraseña del archivo.','secure','bi-unlock','green','pdf',false,{password:''}],
  ['sign','Sign PDF','Firmar PDF','Add a drawn or uploaded signature, or use a certificate.','Firma dibujando, subiendo una imagen o con certificado.','secure','bi-pen','blue','pdf',false,{mode:'upload',page:1,x:10,y:75,width:30,height:15,password:'',signer:''},'visual-sign'],
  ['repair','Repair PDF','Reparar PDF','Recover readable content from a damaged PDF.','Recupera contenido legible de un PDF dañado.','secure','bi-wrench-adjustable','coral','pdf'],
  ['ocr','OCR PDF','Aplicar OCR','Recognize text in scanned PDF pages.','Reconoce texto en páginas PDF escaneadas.','scan','bi-upc-scan','violet','pdf',false,{language:'eng',format:'pdf'}],
  ['scan-to-pdf','Scan to PDF','Escaneo a PDF','Turn photos and scanned images into a PDF.','Convierte fotos y escaneos en un PDF.','scan','bi-camera','blue','jpg,jpeg,png',true,{},'images-to-pdf']
];
export const tools = records.map(([id,name,es,description,descriptionEs,category,icon,tone,formats,multiple,settings,api]) =>
  ({id,name,es,description,descriptionEs,category,icon,tone,formats:formats.split(','),multiple,settings:settings || {},api:api || id}));
