# Triage

Issue: https://github.com/tsahiduek/medusa/issues/1
Title: @medusajs/ui: Drawer and FocusModal close (X) button has no accessible name
Labels: none
Design pull request: none
Open linked pull requests: none

## Route

spec

## Summary

Drawer.Header and FocusModal.Header render a close button with no accessible name. On develop the button is an IconButton whose only child is the XMark icon, with no aria-label, title, or text, so the accessibility tree exposes an unnamed button.

## Affected areas

- packages/design-system/ui/src/components/drawer/drawer.tsx
- packages/design-system/ui/src/components/focus-modal/focus-modal.tsx

## Risk

low

The change adds an accessible name to two existing close buttons. It does not change data, routing, or pointer behavior.

## Suggested approach

The spec should decide the accessible name for both close buttons, using Close as the requested example and Dismiss only if it should match the toast dismiss button. Put that name on the IconButton in Drawer.Header and FocusModal.Header, and cover both with the failing specs already described on the issue.

## Open questions

None.

## Proposed pull request links

None.

## Duplicates closed

None.
