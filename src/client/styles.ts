import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'

const STYLE_ID = 'dsh-skill-manager/styles'

export const SKILL_MANAGER_CSS = `
.dsm-page{display:grid;gap:18px;max-width:980px;color:var(--dsw-alias-label-primary)}
button[data-dsm-skill-nav="true"]>svg{display:none}
button[data-dsm-skill-nav="true"]:before{content:"";display:block;flex:0 0 auto;width:16px;height:16px;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'/%3E%3Cpath d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'/%3E%3Cpath d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'/%3E%3C/svg%3E") center/contain no-repeat}
.dsm-hero{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:24px;align-items:end;padding:24px 26px;border:1px solid var(--dsw-alias-border-l1);border-radius:18px;background:linear-gradient(132deg,var(--dsw-alias-bg-layer-1),color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1)));box-shadow:0 18px 44px rgb(0 0 0 / 12%)}
.dsm-hero:after{content:"";position:absolute;right:-70px;top:-92px;width:250px;height:250px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);border-radius:50%;box-shadow:inset 0 0 0 34px color-mix(in srgb,var(--dsw-alias-brand-primary) 3%,transparent),inset 0 0 0 68px color-mix(in srgb,var(--dsw-alias-brand-primary) 3%,transparent);pointer-events:none}
.dsm-kicker{position:relative;margin:0 0 6px;color:var(--dsw-alias-brand-primary);font-size:10px;font-weight:800;letter-spacing:.17em}
.dsm-hero h2{position:relative;margin:0;font-family:"Iowan Old Style","Baskerville",Georgia,serif;font-size:29px;font-weight:650;letter-spacing:-.02em}
.dsm-hero p{position:relative;max-width:620px;margin:8px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.6}
.dsm-counts{position:relative;z-index:1;display:flex;gap:10px}.dsm-count{display:grid;place-items:center;min-width:72px;min-height:72px;border:1px solid var(--dsw-alias-border-l2);border-radius:50%;background:var(--dsw-alias-bg-layer-2)}
.dsm-count strong{font-family:"Iowan Old Style",Georgia,serif;font-size:24px}.dsm-count span{font-size:9px;letter-spacing:.12em;color:var(--dsw-alias-label-secondary)}
.dsm-search-row{display:flex;justify-content:flex-end}.dsm-library-section{display:grid;gap:12px}.dsm-section-head{display:flex;align-items:end;justify-content:space-between;gap:16px;padding-bottom:10px;border-bottom:1px solid var(--dsw-alias-border-l1)}.dsm-section-head h3{margin:2px 0 0;font-family:"Iowan Old Style","Baskerville",Georgia,serif;font-size:20px}.dsm-section-head>span{color:var(--dsw-alias-label-secondary);font-size:11px}.dsm-section-kicker{margin:0;color:var(--dsw-alias-brand-primary);font-size:9px;font-weight:800;letter-spacing:.14em}
.dsm-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px}
.dsm-actions,.dsm-card-actions{display:flex;flex-wrap:wrap;gap:8px}
.dsm-button{border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:8px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:border-color .15s ease,color .15s ease,background .15s ease}
.dsm-button:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-text,var(--dsw-alias-label-primary))}.dsm-button:active:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,var(--dsw-alias-bg-layer-2))}.dsm-button:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);outline-offset:2px}.dsm-button:disabled{opacity:.48;cursor:wait}.dsm-button[data-danger="true"]{color:var(--dsw-alias-state-error-primary)}
.dsm-search{width:min(270px,100%);height:36px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:0 12px;background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:inherit;outline:none}.dsm-search:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsm-notice{padding:11px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px}.dsm-notice[data-kind="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-error-primary)}.dsm-notice[data-kind="success"]{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-success-primary)}
.dsm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.dsm-card{display:flex;min-width:0;flex-direction:column;gap:12px;padding:17px;border:1px solid var(--dsw-alias-border-l1);border-radius:13px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgb(0 0 0 / 7%);transition:border-color .15s ease,transform .15s ease}.dsm-card:hover{transform:translateY(-1px);border-color:var(--dsw-alias-border-l2)}.dsm-card[data-managed="true"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l1))}
.dsm-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.dsm-card h3{overflow:hidden;margin:0;font-family:"Iowan Old Style","Baskerville",Georgia,serif;font-size:18px;text-overflow:ellipsis}.dsm-card p{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5}
.dsm-card[data-session="true"]{background:linear-gradient(135deg,var(--dsw-alias-bg-layer-1),color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,var(--dsw-alias-bg-layer-1)))}.dsm-card .dsm-when{margin:0;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.dsm-badges{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}.dsm-badge{padding:4px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:99px;color:var(--dsw-alias-label-secondary);font-size:9px;font-weight:800;letter-spacing:.04em;white-space:nowrap}.dsm-badge[data-tone="brand"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 50%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent);color:var(--dsw-alias-brand-text)}
.dsm-meta{display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 10px;font-size:10px}.dsm-meta dt{color:var(--dsw-alias-label-secondary)}.dsm-meta dd{overflow:hidden;margin:0;color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap}
.dsm-card-actions{margin-top:auto;padding-top:3px}.dsm-card-actions .dsm-button{padding:6px 9px;font-size:10px}
.dsm-empty{grid-column:1/-1;padding:42px 20px;border:1px dashed var(--dsw-alias-border-l2);border-radius:13px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}.dsm-empty[data-kind="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l2));color:var(--dsw-alias-state-error-primary)}
.dsm-hidden-input{position:fixed;left:-10000px;width:1px;height:1px;opacity:0}
@media(max-width:780px){.dsm-grid{grid-template-columns:1fr}.dsm-toolbar{align-items:stretch;flex-direction:column}.dsm-search{width:100%}.dsm-counts{display:none}.dsm-section-head{align-items:flex-start;flex-direction:column}}
`

export function installStyles(ctx: ClientContext): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    if (document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`) !== null) return () => {}
    const style = document.createElement('style')
    style.dataset.pluginCss = STYLE_ID
    style.textContent = SKILL_MANAGER_CSS
    document.head.appendChild(style)
    return () => { style.remove() }
  }, 'skill-manager: browser styles')
}
