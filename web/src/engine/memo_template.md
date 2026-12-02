# Screening memo for company {{number}}

Not legal advice. A lead list for a compliance analyst, every line re-runnable.

## Store

- Store: {{store_label}}
- File: `{{store_path}}`
- sha256: `{{store_sha256}}`
- Snapshot date: {{snapshot_date}}

{{store_note}}

Check the file first: `shasum -a 256 {{store_path}}` must print the sha256 above.

## Parameters

- `$number` = `"{{number}}"`
- Ownership chains are capped at {{depth}} hops.

## Statements

These are the statements behind the ownership, OFAC 50 Percent Rule, UK owned-or-controlled and register-flag figures, in the order the command runs them.

{{statements}}
## Reproduce

Run from the repository root. The output has one result envelope per statement, in the order above.

```sh
{{command}}
```
