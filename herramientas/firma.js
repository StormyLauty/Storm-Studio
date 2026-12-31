// Firma versión + huella del instalador con la clave privada (claves/actualiza.key).
const fs = require('fs');
const crypto = require('crypto');
const version = require('../package.json').version;
const exe = fs.readFileSync(`dist/Stormz-Studio-Setup-${version}.exe`);
const sha512 = crypto.createHash('sha512').update(exe).digest('base64');
const yml = fs.readFileSync('dist/latest.yml', 'utf8');
if (!yml.includes(sha512) || !yml.includes('version: ' + version)) throw new Error('latest.yml no corresponde al instalador');
const firma = crypto.sign(null, Buffer.from(version + '\n' + sha512), fs.readFileSync('claves/actualiza.key')).toString('base64');
const { firmaValida } = require('../app/principal/actualiza');
if (!firmaValida(fs.readFileSync('app/recursos/actualiza.pub', 'utf8'), version, sha512, firma)) throw new Error('la firma no se puede comprobar');
fs.writeFileSync(`dist/firma-${version}.txt`, firma + '\n');
console.log('firmada la', version);
