import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = 'https://vnnfuqtdyvjtykjlefvs.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_-OQxlTj9DkW4NW03Sv_Z4w_Err28w9z'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// Same shape app.js already uses: doc(id).set / doc(id).delete / onSnapshot
function collection(table, cols, toRow) {
  const subs = new Set()
  const load = async () => {
    const { data, error } = await supabase.from(table).select('*').order('id')
    if (error) throw error
    return { docs: data.map(r => ({
      id: String(r.id),
      data: () => Object.fromEntries(cols.map(c => [c, r[c]]))
    })) }
  }
  const refresh = async () => {
    try { const s = await load(); subs.forEach(x => x.ok(s)) }
    catch (e) { subs.forEach(x => x.err(e)) }
  }
  const check = ({ error }) => { if (error) throw error }
  return {
    doc: id => ({
      set: async body => {
        const row = toRow(body)
        check(id
          ? await supabase.from(table).update(row).eq('id', id)
          : await supabase.from(table).insert(row))
        await refresh()
      },
      delete: async () => {
        check(await supabase.from(table).delete().eq('id', id))
        await refresh()
      }
    }),
    onSnapshot: (ok, err) => { subs.add({ ok, err }); refresh() }
  }
}

export const txColl = collection('transactions',
  ['type', 'cat', 'amount', 'date', 'note', 'acct'],
  b => ({ type: b.type, cat: b.cat, amount: b.amount, date: b.date, note: b.note ?? '', acct: b.acct ?? null }))

export const accColl = collection('accounts',
  ['name', 'kind', 'opening'],
  b => ({ name: b.name, kind: b.kind, opening: b.opening }))

export const catColl = collection('categories',
  ['type', 'name'],
  b => ({ type: b.type, name: b.name }))

export const setColl = (() => {
  const subs = new Set()
  const refresh = async () => {
    const { data, error } = await supabase.from('settings').select('key,value')
    if (error) return subs.forEach(x => x.err(error))
    const s = { docs: data.map(r => ({ id: r.key, data: () => r.value })) }
    subs.forEach(x => x.ok(s))
  }
  return {
    doc: key => ({
      set: async value => {
        const { error } = await supabase.from('settings')
          .upsert({ key, value }, { onConflict: 'user_id,key' })
        if (error) throw error
        await refresh()
      },
      delete: async () => {
        const { error } = await supabase.from('settings').delete().eq('key', key)
        if (error) throw error
        await refresh()
      }
    }),
    onSnapshot: (ok, err) => { subs.add({ ok, err }); refresh() }
  }
})()

// Simple email + password login screen (no HTML changes needed)
export function requireLogin() {
  return new Promise(async resolve => {
    const { data } = await supabase.auth.getSession()
    if (data.session) return resolve(data.session.user)

    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:var(--bg,#fff);color:var(--fg,#000);padding:16px'
    box.innerHTML = `<form id="lf" style="width:100%;max-width:320px;display:grid;gap:10px;font:16px system-ui">
      <h2 style="margin:0">Daily Spend Log</h2>
      <input id="le" type="email" placeholder="Email" required autocomplete="email" style="padding:12px;font:inherit">
      <input id="lp" type="password" placeholder="Password (6+ characters)" required minlength="6" autocomplete="current-password" style="padding:12px;font:inherit">
      <button type="submit" style="padding:12px;font:inherit">Sign in</button>
      <button type="button" id="lup" style="padding:12px;font:inherit">Create account</button>
      <p id="lm" role="status" style="margin:0;color:#b00;min-height:1.2em"></p>
    </form>`
    document.body.append(box)

    const $q = s => box.querySelector(s)
    const msg = t => { $q('#lm').textContent = t }
    const done = user => { box.remove(); resolve(user) }
    const creds = () => ({ email: $q('#le').value.trim(), password: $q('#lp').value })

    $q('#lf').onsubmit = async e => {
      e.preventDefault()
      const { data, error } = await supabase.auth.signInWithPassword(creds())
      error ? msg(error.message) : done(data.user)
    }
    $q('#lup').onclick = async () => {
      const { data, error } = await supabase.auth.signUp(creds())
      if (error) return msg(error.message)
      data.session ? done(data.user) : msg('Account created. Check your email to confirm, then sign in.')
    }
  })
}