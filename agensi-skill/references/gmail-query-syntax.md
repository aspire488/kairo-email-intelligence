# Gmail query syntax (allowlisted)

`search-query` and `fetch --query` accept only these operators. Anything else is rejected with exit code 2.

`from:` `to:` `cc:` `bcc:` `subject:` `label:` `is:` `has:` `in:` `after:` `before:` `older_than:` `newer_than:` `filename:` `larger:` `smaller:` `category:` `list:` `deliveredto:`

Examples

- `is:unread newer_than:2d`
- `from:notifications@github.com subject:failed newer_than:7d`
- `has:attachment filename:pdf after:2025/01/01`
- `from:alice "quarterly report"`
- `-category:promotions in:inbox`

Rules

- Max 500 characters; no control characters.
- Operator-looking text inside double quotes is treated as a phrase.
- `newer_than:` takes `d`, `m`, `y` suffixes (days, months, years). "last week" becomes `newer_than:7d`.
- Natural-language conversion is heuristic (unread, starred, attachments, today, this week, from X, GitHub/PR). Always show the user the final query.
- Maximum 50 messages per `fetch`.
- If a user wants an operator that is not allowlisted, explain and offer an allowed alternative. Do not rewrite it to get around the check.
