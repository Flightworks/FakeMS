# Track symbols

FakeMS draws each fictional contact from one generator. The map no longer keeps a separate copy of the square, the letters and the speed line. Open the review sheet on the tablet you will use for the decision:

`?symbols=catalog`

The AIS contacts themselves are unchanged: green, red, orange and white squares, with the track number, a letter and the speed in knots. Ownship, waypoints, bases and the red aircraft diamonds on the map are unchanged. Real AIS stays off. Every contact in the sheet is synthetic.

APP-6, OMS, UCI, CAL and symbology conformity are unestablished. The shapes are an experimental extension of the squares from [issue #24](https://github.com/Flightworks/FakeMS/issues/24), inspired by a frame-and-label convention.

## What the generator reads

The generator does not read the network and it does not know the map. A small adapter copies a surface contact into a presentation input. The composer (`utils/trackSymbol/generate.ts`) returns a frame, labels, an optional line and a list of values it refused to draw. React only paints that result.

Verified fields come from the pinned `sigma-contracts` 0.3.0 `Entity` profile and from [ADR 0004](https://github.com/Flightworks/Sigma/blob/39ccc133eac7bb85e9fd04d241b019b6c6c5f6a7/docs/history/0004-bootstrap-exchange-alignment.md). The profile's identity block contains environment and a confidence. The only environment value the profile accepts is `SEA_SURFACE`. Status is `CONFIRMED` or `DROPPED`. Velocity is optional true north and east, in metres per second, and is already converted to knots and true course before it reaches the generator. No affiliation, platform type or vessel class is present in that profile, so none is invented here.

Local fields stay local. Identification (`Neutral`, `Hostile`, `Suspect`, `Unknown`, `Friend`), domain (`Air`, `Surface`, `Ground`), the track number, the radar or AIS sensor name and the RX mark are FakeMS presentation. They are not UCI fields. `Friend` already exists for scenario tracks. It is not one of the four AIS colors.

| You see | When |
| --- | --- |
| Green, red, orange or white square | Sea surface, or a local Surface domain, with Neutral, Hostile, Suspect or Unknown. This is the AIS contact. |
| Blue square, letter F | Local Friend. Not used by the four AIS contacts. |
| Diamond | Sensor `RADAR`, and the other characteristics agree. Same square, turned 45°. |
| Red circle | Local Air, and the sensor is not radar. Not on the map yet. |
| Green horizontal bar | Local Ground. Not on the map yet. |
| White box, or a white ring on a circle | The contact is selected. |
| `RX` before the letter | Synthetic contact received from another program. |
| No speed text | Neighbours are close, or the screen is narrower than 360 CSS px and the contact is not selected. |
| Square alone | Neighbours overlap. The selected contact keeps both labels. |
| No line | Speed is zero or missing, course is missing, the status is not a live contact, or VECTORS is off. |
| Line stops at 70 CSS px | Speed would draw a longer line. The knot number is still the reported speed. |
| Long dashes, no line | Status `DROPPED`. The knot number remains as the last reported speed. |
| Short dashes, no line | Status text is neither Confirmed nor Dropped. |
| Dashed circle | The environment is not `SEA_SURFACE`, the domain and environment disagree, or the type has no verified symbol. A recognized letter can remain. The sea square is not used. |
| Slate square and `?` | The identification is missing or not one of the five names. It is not painted white. White already means Unknown. |

Confidence is a verified number from 0 to 100. It is not written on the symbol. A percentage would look like a certainty the display has not defined. The optional text label is already the marker name. It is not repeated on the square.

The speed line is 1.5 CSS px per knot, measured from the edge of the frame, and it follows the map rotation. It is screen space, not a prediction of where the contact will be. A line is drawn only when the speed is finite and greater than zero and the true course is finite. A missing course does not fall back to north.

## How to try it

1. Open `?symbols=catalog`. Read the sentence under each picture. The card shows the whole symbol. The map marker stays 48 CSS px, so the overlap rules (88 px and 52 px) stay valid, and on the map the speed line can extend past the marker.
2. Open `?nav=sim&tracks=fixtures`, turn AIS on, and compare the four contacts with the first four cards.
3. Open `?nav=sim&tracks=dense` to see crowded labels drop the speed, then the number. Select one contact with INFO. Its labels stay.

## Dependency choice

No package was added.

[milsymbol](https://github.com/spatialillusions/milsymbol) is MIT-licensed and was not used. It draws SIDC symbols. On this display those symbols would be read as MIL-STD-2525 or APP-6, and that conformity is unestablished. The UCI 2.6 schema archive was not vendored. The fields used here are already in `@flightworks/sigma-contracts` 0.3.0. Distribution of that schema is covered by the Sigma interoperability notes. This change does not copy symbol geometry out of it, because the schema does not define any.

The order of decision was:

1. Reuse a standard. The verified `Entity` profile has environment, status and velocity. It has no icon, frame or color. There is nothing graphical to reuse.
2. Adapt an existing drawing. `sigma-map` 0.3.5 already paints Foundation plot kinds (a triangle for `ais-vessel`, a chevron for `air-track`, and others). Those shapes do not carry identification, a speed line, selection or missing data. Using them for AIS would replace the reviewed squares. The chevron also looks like a second speed line. They stay in the SDK.
3. Isolated extension. The generator keeps the issue #24 squares and adds frames only where the characteristics differ. Unrecognized values get a dashed circle or a question mark instead of a borrowed shape.
4. An adapter from APP-6 was not built.

## Later move into sigma-map

Do not add a symbology package yet. One application uses this, the frames are still under review, and `sigma-ui` owns controls rather than map symbols.

The piece that can move is the composer: a pure function from a presentation input and a policy object to a draw-model. It does not import Leaflet, React or a FakeMS entity. `sigma-map` already builds markers with `createStabilizedMarkerIcon`, so the draw-model can become the marker content there without a new module.

What should stay in FakeMS until you accept it is the policy: the four AIS colors, the Friend blue, the radar diamond, the 1.5 px/kt line, the 70 px cap, and the 88 px / 52 px label gaps. Those are this application's experiment.

Proposed Sigma issue, not opened here:

**Title.** sigma-map: draw a track from a host-supplied symbol model

**Body.** FakeMS #41 has a pure composer that returns a frame, labels, an optional speed line and the values it refused to draw. `sigma-map` 0.3.5 paints Foundation plot kinds with its own CSS shapes. Those shapes are not identity-aware. After the FakeMS frames are accepted, teach the marker factory to render the host's model. Keep the FakeMS color and radar policy in the host. Do not claim a symbology standard. No new package.

The owner decision that gates that issue is below.

## Decision

The AIS squares on the map match the previous release. The catalogue's air circle, ground bar and Friend blue are not on those contacts. Exercise air plots still arrive as radar surface contacts, so they stay diamonds.

Please decide, from the tablet sheet:

- whether the air circle and the ground bar are the frames to keep
- whether a radar contact that is also Air should stay a diamond
- whether Friend blue (`#38bdf8`, letter F) is acceptable beside the four AIS colors
