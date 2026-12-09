# Screening memo for company {{number}}

Not legal advice. LinkMap gives a compliance analyst leads to review, and you can re-run every line.

## Store

- Store: {{store_label}}
- File: `{{store_path}}`
- sha256: `{{store_sha256}}`
- Snapshot date: {{snapshot_date}}

{{store_note}}

Check the file first: `shasum -a 256 {{store_path}}` must print the sha256 above.

## Parameters

- `$number` = `"{{number}}"`
- Owners are listed through chains of up to {{depth}} hops; {{regime_hops}}.

## Statements

These are the statements behind the ownership, OFAC 50 Percent Rule, UK owned-or-controlled and register-flag figures, in the order the command runs them.

{{statements}}
## Reproduce

Run it from the repository root. With --mode envelope, the output holds one JSON result per statement, in the order above.

```sh
{{command}}
```
