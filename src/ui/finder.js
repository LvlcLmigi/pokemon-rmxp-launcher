const $ = id => document.getElementById(id)
$('back').onclick = () => finder.act('back')
$('use').onclick = () => finder.act('use')
finder.on(s => { $('u').textContent = s.url; $('back').disabled = !s.back; if (s.title) $('t').textContent = s.title })
