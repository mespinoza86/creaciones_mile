// Genera las claves VAPID de las notificaciones push y las escribe en un archivo .env, sin mostrar la privada.
// Uso: node scripts/claves-push.js .env        (local)
//      node scripts/claves-push.js .env.neon   (producción; después se copian a Render)
// Si el archivo ya tiene claves, no las cambia: cambiarlas obliga a activar los avisos de nuevo en cada celular.
import { readFile, writeFile } from 'node:fs/promises';
import { generateVAPIDKeys } from 'web-push';

const archivo = process.argv[2];
if (!archivo) { console.error('Indique el archivo: node scripts/claves-push.js .env'); process.exit(1); }
let contenido = '';
try { contenido = await readFile(archivo, 'utf8'); } catch { /* se crea */ }

if (/^VAPID_PRIVATE_KEY=.+$/m.test(contenido)) {
  console.log(`${archivo} ya tiene claves push. No se cambiaron.`);
} else {
  const { publicKey, privateKey } = generateVAPIDKeys();
  const lineas = { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey };
  for (const [clave, valor] of Object.entries(lineas)) {
    const regex = new RegExp(`^${clave}=.*$`, 'm');
    contenido = regex.test(contenido) ? contenido.replace(regex, `${clave}=${valor}`) : `${contenido.replace(/\n?$/, '\n')}${clave}=${valor}\n`;
  }
  await writeFile(archivo, contenido);
  console.log(`Claves push guardadas en ${archivo}. Clave pública: ${publicKey}`);
}
