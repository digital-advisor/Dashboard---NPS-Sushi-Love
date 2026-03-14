const https = require('https');
const fs = require('fs');

const url = 'https://storage.googleapis.com/aistudio-user-content-prod/5906f3b0-d1b1-4775-81b3-c155d9d714d5/image2.png';
const file = fs.createWriteStream('public/logo.png');

https.get(url, response => {
  response.pipe(file);
  file.on('finish', () => {
    file.close();
    console.log('Download completed');
  });
}).on('error', err => {
  fs.unlink('public/logo.png');
  console.error('Error downloading:', err.message);
});
