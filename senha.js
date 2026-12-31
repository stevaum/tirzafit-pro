// Página do botão "Trocar a senha" do e-mail: só repassa o token para o app (tirzafit://senha). Não guarda nada.
// O token vem depois do # (não vai para o servidor) e só é usado pelo app quando a pessoa digita a senha nova.
'use strict';
(function () {
  var h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  var t = (h.get('token_hash') || '').toLowerCase();
  var ok = /^[a-f0-9]{20,128}$/.test(t) && h.get('type') === 'recovery';
  var a = document.getElementById('abrir');
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignora */ }
  if (!ok) {
    a.hidden = true;
    document.getElementById('texto').textContent = 'Link incompleto. No app, peça um novo código em Esqueci a senha.';
    return;
  }
  var q = 'senha?token_hash=' + t + '&type=recovery';
  var android = /android/i.test(navigator.userAgent);
  a.href = android ? 'intent://' + q + '#Intent;scheme=tirzafit;package=com.tirzafit.app;end' : 'tirzafit://' + q;
  if (android) setTimeout(function () { location.href = a.href; }, 400);
}());
