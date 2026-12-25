const ORDERS = [
  { id: 1048, who: 'Lima Studio', total: '$420.00', status: 'Paid', day: '9 Dec 2026', num: '12/09/2026' },
  { id: 1047, who: 'Okafor & Sons', total: '$1,180.00', status: 'Overdue', day: '3 Dec 2026', num: '12/03/2026' },
  { id: 1046, who: 'Wei Books', total: '$75.50', status: 'Paid', day: '28 Nov 2026', num: '11/28/2026' },
  { id: 1045, who: 'Cruz Catering', total: '$640.00', status: 'Overdue', day: '21 Nov 2026', num: '11/21/2026' },
]
const $ = (s) => document.querySelector(s)
// One dialog for adding a thing: names it, says so afterwards, and Cancel or Escape leaves.
function addDialog(opener, title, label, action, onAdd) {
  const d = document.createElement('dialog')
  d.setAttribute('aria-labelledby', 'add-title')
  d.innerHTML = `<form novalidate><h2 id="add-title">${title}</h2><label for="add-name">${label}</label><input id="add-name" autocomplete="off" aria-describedby="add-problem"><p class="problem" id="add-problem" role="alert"></p><div class="buttons"><button type="button">Cancel</button><button class="main">${action}</button></div></form>`
  document.body.append(d)
  const input = d.querySelector('input'), problem = d.querySelector('.problem')
  opener.onclick = () => { input.value = ''; problem.textContent = ''; d.showModal(); input.focus() }
  d.querySelector('button[type=button]').onclick = () => d.close()
  d.addEventListener('close', () => opener.focus())
  d.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    const v = input.value.trim()
    if (!v) { problem.textContent = `Enter a name.`; input.focus(); return }
    onAdd(v); d.close()
  }
}
const text = (s) => { const t = document.createElement('span'); t.textContent = s; return t.innerHTML }
