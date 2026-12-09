## Design approval

The design is in this pull request's body and in the task folder.

A person with write access to this repository can reply `approve` to accept this design.
Reply `revise` and then what should change, to send it back.
Comments from other people are not an approval and are not a revision.

Design does not merge this pull request.
After you approve it, ClearPath adds clearpath:fast-track and leaves this pull request open so implementation can commit here.

# Design

Issue: https://github.com/tsahiduek/medusa/issues/1
Triage: instances/medusa/tasks/medusajs-ui-drawer-and-focusmodal-close-f08d7995-1b2f-4443-aed1-caf681b16226/triage.md
Task: f08d7995-1b2f-4443-aed1-caf681b16226

## Problem

Drawer.Header and FocusModal.Header render a close button with no accessible name. On develop the button is an IconButton whose only child is the XMark icon. It has no aria-label, title, or text, so the accessibility tree exposes an unnamed button. axe reports button-name, and the control fails WCAG 2.2 SC 4.1.2.

## Constraints

Add the accessible name without changing pointer behavior, keyboard dismissal, data, or routing. Use the same mechanism as the toast dismiss button in packages/design-system/ui/src/components/toast/toast.tsx, which sets aria-label on the IconButton. The name is Close. Dismiss stays the toast-only label.

## Proposed change

Set aria-label="Close" on the IconButton inside Drawer.Header in packages/design-system/ui/src/components/drawer/drawer.tsx and on the IconButton inside FocusModal.Header in packages/design-system/ui/src/components/focus-modal/focus-modal.tsx. Leave the XMark icon, the esc Kbd, and RadixDialog.Close as they are.

## Areas to touch

- packages/design-system/ui/src/components/drawer/drawer.tsx
- packages/design-system/ui/src/components/focus-modal/focus-modal.tsx
- packages/design-system/ui/src/components/drawer/drawer.spec.tsx
- packages/design-system/ui/src/components/focus-modal/focus-modal.spec.tsx

## Test plan

- Render an open Drawer with Drawer.Header and a title, and expect getByRole("button", { name: "Close" }).
- Render an open FocusModal with FocusModal.Header and a title, and expect getByRole("button", { name: "Close" }).
- Keep the existing toast spec expecting the dismiss button name Dismiss.

## Remaining risks

- The accessible name is a hardcoded English string, the same way the toast dismiss button hardcodes Dismiss.
