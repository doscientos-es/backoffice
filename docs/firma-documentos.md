# Firma de documentos desde Backoffice

Pulsa **Abrir para firmar** en una propuesta enviada y vigente, un NDA pendiente
o un albarán pendiente. **Firmar aquí** abre el portal del cliente en otra
pestaña. Para firmar con el móvil, escanea el QR o copia el enlace. Las propuestas
protegidas siguen pidiendo su contraseña al abrir el flujo de firma.

El QR y el enlace permiten acceder al mismo documento: comparte solo con quien
deba revisarlo. Los PDF vigentes de propuesta y los NDA pendientes también llevan
un QR. No lo compartas desde un PDF antiguo, especialmente si cambió el contenido
de la propuesta; descarga uno actual y confirma en pantalla la versión a firmar.
Tras firmar en otro dispositivo, vuelve al Backoffice y actualiza la ficha para
ver el estado. Abrir el diálogo no envía ni firma ningún documento.

Para añadir otro tipo de documento, usa `DocumentSigningDialog` con su ruta de
portal y muéstralo solo cuando sea firmable. Reusa `SignatureConsentForm` si
encajan sus campos. El servidor de cada documento sigue siendo responsable de
validar acceso, estado, versión, identidad declarada y consentimiento, y de
registrar la firma una sola vez. No uses un enlace de vista previa interna como
enlace de firma.
