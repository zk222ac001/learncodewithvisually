'use strict';
// In-memory UI demo only. Never represents a verified account or entitlement.
const products = new Map([
  ['pro-monthly', 'Pro monthly · €9.99/month'],
  ['pro-annual', 'Pro annual · €89.99/year'],
  ['memory-workbook', 'Advanced C Memory Workbook · €9.99'],
  ['oop-masterclass', 'C++ OOP Masterclass · €9.99'],
  ['python-projects', 'Python Projects with Unit Tests · €9.99']
]);
const selection = products.get(new URLSearchParams(location.search).get('plan'));
const byId = id => document.getElementById(id);
let signedIn = false;
byId('selection').textContent = selection || 'No valid selection';
function render() {
  byId('identity').textContent = signedIn ? 'Fictional demo learner (not authenticated)' : 'Signed out of demonstration';
  byId('sign-in').disabled = signedIn;
  byId('sign-out').disabled = !signedIn;
  byId('checkout').disabled = !signedIn || !selection;
}
byId('sign-in').addEventListener('click', () => { signedIn = true; render(); });
byId('sign-out').addEventListener('click', () => {
  signedIn = false;
  byId('result').textContent = 'Demo session ended. No purchase was stored.';
  render();
});
byId('checkout').addEventListener('click', () => {
  if (!signedIn || !selection) return;
  byId('result').textContent = 'Simulation complete. No payment, Stripe request or entitlement was created.';
});
render();
