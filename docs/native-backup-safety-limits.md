# Native backup safety limits

Backup export and restore use allocation budgets of 64 MiB for encoded JSON,
32 MiB for each photo, and 100,000 total metadata record/reference entries.
These are safety budgets introduced by the allocation fix, not historical
product maxima. A larger historical backup receives a recoverable error;
records and photos are never truncated or silently dropped. Its source files
remain available for a future compatible conversion or streaming importer.

Package photos are staged sequentially, so there is no aggregate photo-byte
cap. Schemas 1–5, direct selection of package metadata, optional legacy fields,
shared photos, reference-union recovery and transactional restore remain.
An export outside the budgets fails without producing an incomplete bundle.
The separate 5 MiB web-import and 1 MB AI-image limits do not define native
backup compatibility.

The reader inspects an opened regular file, rejects oversized files before
reading, and counts actual bytes in bounded chunks so growth cannot bypass
the limit. JSON entry counts and embedded-photo encoded sizes are checked
before materializing typed records or decoding embedded photo data. Restoring
an invalid or oversized later photo cleans up only newly staged replacements;
the existing store and original photos remain intact.
