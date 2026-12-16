# Spelled-out state on Helly Hansen carts

**Date:** 2026-12-16
**Status:** accepted
**Author:** collaborative

## Context

Seller Central sometimes stores a US state as a full name (`New York`, `Texas`)
instead of the USPS code. HH Workwear carts were drafted with that name.
Verification compared the strings, so `New York` matched `New York` and the
order went Ready, then Placed. The Helly Hansen cart expects the 2-letter code.
Order details are not wrong — that is the Amazon value.

## Decision

- Order details stay as Seller Central sent them.
- A Helly Hansen draft (Sportswear and Workwear) posts the USPS code when the
  name is a known US state, DC, territory, or armed-forces region. Other
  countries are unchanged. Thorogood is unchanged.
- After draft, live verification treats `New York` and `NY` as the same state,
  so a corrected cart can still be Ready.
- If the live cart state is still not a 2-letter code, that row fails. Cart
  becomes Review (`State: NY → New York`) and Place Order skips it. Regenerate
  the cart to send the code.
- Before a cart exists, the buyer cell says the draft will use the abbreviation.
  After a draft, it says the cart uses that abbreviation (`NY`). An order
  already placed with the full name keeps a note that says so. That does not
  rewrite a placed cart.
- The spelled-out note has a ? button. It opens the shared name-to-code list,
  scrolled to that order's state with the row highlighted. The same button
  sits on the state row in the cart check.

## Consequences

- Batches already placed keep the state that was submitted.
- An open draft that still has the full name on the cart moves to Review the
  next time it is checked or placed. Regenerate, then it can go Ready.
