// Phase 1 shell: shows which optional keys are configured and the saved contacts.
const $ = (sel) => document.querySelector(sel);

async function loadStatus() {
  const res = await fetch('/api/status');
  const { keys } = await res.json();
  $('#keys').innerHTML = [
    `<span class="badge on">Voice: browser speech (free)</span>`,
    `<span class="badge ${keys.claude ? 'on' : ''}">Claude chat: ${keys.claude ? 'on' : 'key not set'}</span>`,
    `<span class="badge ${keys.sms ? 'on' : ''}">Real SMS: ${keys.sms ? 'on' : 'key not set'}</span>`,
  ].join('');
}

async function loadContacts() {
  const contacts = await (await fetch('/api/contacts')).json();
  $('.contacts').innerHTML = contacts
    .map((c) => `<li><span>${c.name} <small>${c.phone || 'no phone'}</small></span></li>`)
    .join('');
}

loadStatus();
loadContacts();
