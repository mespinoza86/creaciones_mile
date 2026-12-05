// Service worker del panel: recibe los avisos push y los muestra aunque el panel esté cerrado.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', evento => evento.waitUntil(self.clients.claim()));

self.addEventListener('push', evento => {
  let datos = {};
  try { datos = evento.data?.json() ?? {}; } catch { datos = { cuerpo: evento.data?.text() ?? '' }; }
  evento.waitUntil((async () => {
    await self.registration.showNotification(datos.titulo || 'Creaciones Mile', {
      body: datos.cuerpo || '',
      icon: '/icono-192.png',
      image: datos.imagen,
      tag: datos.tag,
      data: { url: datos.url || '/admin' }
    });
    // Si el panel está abierto, que se actualice solo.
    for (const ventana of await self.clients.matchAll({ type: 'window' })) ventana.postMessage({ tipo: 'aviso' });
  })());
});

self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.url || '/admin', self.location.origin).href;
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const panel = ventanas.find(v => new URL(v.url).pathname.startsWith('/admin'));
    if (panel) {
      await panel.focus();
      panel.postMessage({ tipo: 'abrir', url });
    } else await self.clients.openWindow(url);
  })());
});
