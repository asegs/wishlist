import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { t } from './lib/copy'

document.title = t('app.name')

export default mount(App, { target: document.getElementById('app')! })
