# Centix · Soporte técnico

Web de apoyo al diagnóstico de incidencias de internet. Incluye acceso autenticado,
resumen, tickets, reportes, dashboard con filtros y administración según el rol.

La aplicación utiliza Supabase Auth y las políticas de acceso de la base de datos.
Este repositorio contiene únicamente la versión compilada de la web; los registros
de Supabase y las credenciales de usuarios no se incluyen en los archivos.

## Publicación

En Settings > Pages seleccionar Deploy from a branch, main y / (root).
Dirección prevista: https://chanocrypto0510-prog.github.io/centix-soporte/

## Conector

El archivo centix-diagnostico.user.js corresponde a la versión 0.3.1 del conector
para Tampermonkey. La captura requiere las sesiones autorizadas de Centix y SmartOLT
en el mismo perfil del navegador. El asesor revisa y guarda el diagnóstico en la web.
Los parámetros del router se ingresan manualmente; no se realizan cambios de configuración.
