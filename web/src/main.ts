import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { loadCopy, t } from './lib/copy'

// Load the text (with any server-side overrides) before the first render.
loadCopy().then(() => {
  document.title = t('app.name')
  mount(App, { target: document.getElementById('app')! })
})
