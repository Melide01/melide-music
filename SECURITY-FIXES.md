# Security review correction

The previous security review and its claimed fixes were not adequately verified.
In particular, DOMParser does not sanitize HTML, and moving parsed nodes into the
document is not a general XSS defense. The reported Markdown, cart, and redirect
issues require independent verification; do not treat them as confirmed or fixed
on the basis of the previous report.

The admin interface loads its HTML and script from the authenticated API.
The API response contains `html` and `script`, not `script_hash`. A hash supplied
alongside the script by the same API would not protect against a compromised API:
an attacker able to change the script could also change the hash. HTTPS and the
API's access controls remain important, and the admin page trusts the API response.
The earlier integrity-check implementation has been removed because it broke the
existing API contract.
