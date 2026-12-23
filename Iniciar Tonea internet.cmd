@echo off
rem Abre Tonea para usarla desde el telefono en la misma Wi-Fi y tambien por Internet (HTTPS, tunel de Cloudflare).
rem La direccion y su codigo QR salen en Cuenta - Usar desde el telefono. Todo lo que entra por Internet pide la clave.
call "%~dp0Iniciar Tonea.cmd" internet
