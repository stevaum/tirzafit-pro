// Página do convite do desafio: só mostra o código e tenta abrir o app (tirzafit://desafio/CODIGO). Não guarda nada.
'use strict';
(function () {
  var c = (new URLSearchParams(location.search).get('c') || '').toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);
  var ok = /^[A-HJ-NP-Z2-9]{6}$/.test(c);
  document.getElementById('codigo').textContent = ok ? c : 'código inválido';
  var a = document.getElementById('abrir');
  if (!ok) { a.hidden = true; return; }
  var android = /android/i.test(navigator.userAgent);
  a.href = android ? 'intent://desafio/' + c + '#Intent;scheme=tirzafit;package=com.tirzafit.app;end' : 'tirzafit://desafio/' + c;
}());
