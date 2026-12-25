# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Teenagers are the primary users. They make and share New Year’s resolutions with friends. Friends and other invitees can visit a fridge and leave a note, including without an account.

The exact age range is undecided.

## Product Purpose

Bad Resolutions is a browser game built around a shareable refrigerator. The owner pins public resolutions, and friends pin sealed notes that open together at the start of the new year.

## Positioning

Each fridge combines the owner’s public resolutions with friends’ sealed notes. The note text stays hidden from everyone, including the fridge owner, until January 1, 2027 at midnight in the owner’s configured timezone.

## Operating Context

People open a fridge through a shareable `/u/:slug` link on desktop or mobile. A visitor may read public resolutions and leave a sealed note with a name or pseudonym. Owners sign in with Google, claim a URL, and manage their public resolutions and fridge appearance.

## Capabilities and Constraints

- Vite serves the game as a static site on Vercel. Firebase Auth and Cloud Firestore on Spark handle persistent state. No custom backend runs in production.
- Authentication is Google OAuth through Firebase. Guests can browse and pin sealed notes.
- Owners can add and edit their public resolutions, set a display name and timezone, and customize their fridge.
- Owners cannot remove or hide friends’ notes. Account deletion removes the owner’s fridge and its notes.
- Friend note text must be masked in the database before the unlock timestamp. The default timezone is `Asia/Kolkata`.
- The current unlock date is January 1, 2027. The year and lock behavior are product requirements for this release.
- The experience is mobile-first. Design the small-screen layout and interactions as the primary experience, then adapt them for larger screens.
- The SRS does not specify age-specific account rules, reporting, or community safety processes; those remain open decisions.

## Brand Commitments

The game opens directly on the fridge. Its voice is playful and concise, with a winter and New Year setting. The existing note experience uses handwritten-style lettering. The user wants the interface to look cool and use minimalist SVGs.

## Evidence on Hand

- The user-supplied Software Requirements Specification: detailed product, interaction, and security requirements.
- `public/backdrops/`, `public/magnets/`, and `public/sfx/`: existing interface assets.
- No real testimonials, customer counts, or other marketing proof are established. Do not invent them.

## Product Principles

1. Make resolutions easy to share with people who matter.
2. Keep a friend’s note genuinely private until its agreed reveal time.
3. Give each fridge owner control over their own public resolutions and visual space.
4. Make the reveal a shared New Year moment.
