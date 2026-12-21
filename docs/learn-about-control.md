# Learn about control

The learning page is at `learn-control/`. Open it through **Learn about control**, to the right of About me on the welcome page, or visit the route directly. **Back into space** appears in the upper-left corner and returns to the welcome page.

The welcome link launches a spacecraft from the central light along a curved approach toward the observer. Its heading follows the projected trajectory, and decreasing depth makes it grow as it sweeps across the view. The approach and final close-up form one continuous 4.4-second animation; the welcome scene starts fading at 3.5 seconds. Skip animation and Escape go straight to the learning page. Reduced motion and paused decorative motion skip the sequence. Ordinary links, modified clicks, and direct visits still work without session storage.

## Try the flight lab

1. Select **Guided example** for a balanced PID with an IMU and navigation reference. The camera stays fixed while the craft follows the example route.
2. Press **Start**, or use **Step 0.1 s** to advance deliberately. A sideways force is applied at 8 seconds. Watch the orange thrust arrow and green actual trail.
3. Choose **Oscillating**, or reduce D, to see a visibly worse response. P, I, and D can change during flight. Their changes appear on the telemetry timeline.
4. Reset to compare a new attempt with the previous trail and metrics. The same disturbance and asteroid timing repeat. Compare over the same elapsed time when one attempt stops early.
5. Try the numbered experiments for coasting, open-loop commands, sensing without control, feedback, tuning, persistent disturbance, IMU drift, mass, and unsafe routes.

On desktop, the configuration panel scrolls independently so lower settings remain reachable beside the arena. Guided examples with a controller collapse the sensor card to leave the tuning controls visible. Expand Add sensors to change the equipment. On narrow screens the panel moves below the flight and telemetry.

**Add path** enables clicks or taps in the arena. Drag an existing waypoint with a mouse or touch to reshape the route. Select a point and press **Remove waypoint**, or choose **Remove all waypoints** to clear the route. The waypoint list provides equivalent coordinate editing, reordering, and individual removal. Undo restores one complete edit, including a drag or removal of all points. Load example restores the example route. Escape cancels a drag, and Delete removes a selected point while the arena has focus. Removing the last point disables Start until a valid route is added.

A route can contain up to 12 points, at least 3 m apart, with x between 4 and 116 m and y between 4 and 76 m. Dragging stays inside those bounds. A drop too close to a neighboring point leaves the route unchanged. The displayed curve passes through every waypoint with nonzero speed at intermediate points and brakes to rest only at the final point. Sharp reversals need a curved turnaround. Warnings cover stationary asteroids along the curve and curves approaching the flight boundary; widen the turn or move the points inward. Attempts end after at most three minutes.

Pause before editing hardware or the route. Those edits remain pending until Reset. Pause freezes the craft, hazards, sensors, and controller state. A hidden tab or substantial viewport resize pauses the experiment without changing its world coordinates. Space pauses or resumes only while the arena has focus. It does not intercept typing or slider keys elsewhere.

Collisions and departures from the training area reset the simulation and leave it paused. They preserve the route, settings, previous trail, and impact location. The popup provides Show impact and Dismiss. There is no automatic collision avoidance.

## What the model represents

This is a fixed, angled rendering of planar rigid-body motion. It includes translation, yaw, mass, inertia, bounded reaction thrusters, turning torque, and actuator lag. It has no gravity, aerodynamic drag, orbital mechanics, or six-axis attitude dynamics. Turning the nose does not redirect existing velocity. The craft must use thrust to brake.

The nominal craft is 500 kg with inertia 1,600 kg m², a 1,500 N combined translation limit, a 600 N m torque limit, and 0.15 s actuator response. Changing mass scales inertia for the same shape. An independent inertia setting is also available. The controller's nominal model stays at 500 kg and 1,600 kg m² so changing the actual plant does not silently retune the controller.

Waypoints produce a piecewise quintic reference with shared, nonzero velocity at intermediate points and continuous acceleration. Launch and final arrival have zero velocity and acceleration. A common time scaling bounds speed by 4 m/s, acceleration by 1 m/s², and nominal angular acceleration by 0.22 rad/s² without breaking continuity at the joins. Subdivided Bezier derivative bounds cover behavior between samples. The route preview, obstacle warnings, and cross-track measurement use samples of this same curve. The same nominal feedforward maneuver is used with and without feedback.

Without a controller, Start applies a brief body-forward impulse and then coasts. A PID with no sensors executes only the nominal timed commands. Its correction gains are inactive. With valid sensor data, PID corrects estimated position and velocity error. Sensor-free open loop can work for a sufficiently predictable plant; the disturbance example demonstrates its lack of correction.

The visible PID sliders scale translation gains. Their physical coefficients are `Kp = 400 × P` N/m, `Kd = 900 × D` N s/m, and `Ki = 80 × I` N/(m s). Balanced is P 1, D 1, I 0. Angular control has separate Advanced multipliers. Known command saturation feeds the anti-windup calculation; it does not read an unmeasured true force.

## Measurements and observer information

The IMU supplies noisy body acceleration and yaw rate. Integration starts from the known launch pose at rest. Bias and noise cause drift. Navigation reference simulates a known-landmark tracker that supplies position and heading fixes. It does not perform image processing, model occlusion, or assume deep-space GPS availability.

The estimator propagates IMU measurements and corrects them with reference fixes when available. It estimates rates from successive reference fixes when there is no IMU. It uses simple complementary corrections and first-order extrapolation for measurement age, rather than a full delayed-state Kalman filter. Large configured delays remain a useful limitation to explore, not a claim of accurate real-world navigation.

Measurements have independent sample and delivery timestamps. IMU data is stale after its configured delay plus the larger of 0.1 seconds and three sample periods. Reference data is stale after its delay plus three periods. Losing the reference at 12 seconds leaves inertial feedback available if an IMU is installed. With no valid measurements, feedback correction and integral accumulation stop while the planned feedforward continues.

Only sensor sampling, rendering, collision detection, and observer metrics read true state. The controller receives a reference and estimated state. The solid trail and numeric error metrics show actual motion for the learner. The dashed trail shows the craft's belief. An onboard arrival report can therefore disagree with actual arrival under IMU drift; the final message reports that difference explicitly.

## Files and configuration

| File | Purpose |
| --- | --- |
| `learn-control/index.html`, `assets/css/control.css` | Page structure, controls, responsive layout, and explanatory text. |
| `assets/js/control.js` | Page state, UI events, reset and comparison, and animation scheduling. |
| `assets/js/control-entry.js`, `control/entry-flight.js` | Curved approach through depth, shared navigation guard, skip and cancellation. |
| `assets/js/control/scenarios.js` | Default settings, lesson copy, gain presets, asteroid positions, and disturbances. |
| `assets/js/control/path.js` | Route validation, reference generation, and cross-track measurement. |
| `assets/js/control/simulation.js` | Fixed-step physics, actuator lag, collision events, and metrics. |
| `assets/js/control/sensors.js`, `estimator.js`, `controller.js` | Measurement boundary, state estimation, and control law. |
| `assets/js/control/renderer.js`, `math.js` | Canvas drawing, coordinate transforms, trails, plots, and geometry. |
| `assets/images/control/spacecraft.svg` | Shared spacecraft artwork. Asteroids are drawn procedurally. |

Physics runs at 120 Hz, control at 60 Hz, default IMU sampling at 60 Hz, and default reference sampling at 10 Hz. Rendering uses a separate clock with at most 12 catch-up steps. Slow rendering can slow simulation time; it does not trigger an unlimited catch-up loop. Readouts and recorded samples update at 10 Hz. Trails and telemetry retain up to three minutes; gain-event history is bounded.

Reduced motion removes the cinematic and decorative effects. The page starts paused and offers deliberate stepping. Run simulation explicitly opts into continuous essential movement. The global motion button also pauses a running simulation. If the saved pause preference is active, the launch button explicitly reads Resume motion and start.

## Verification

Run the numerical and existing site checks, then build the offline site:

```sh
npm.cmd test
npm.cmd run build:offline
npm.cmd run preview
```

The simulation tests cover conservation of unforced motion, mass and inertia scaling, reference bounds, repeatability at 30/60/144 Hz rendering, pause behavior, the measurement boundary, open-loop comparisons, nearby tuning values, drift correction, latency and stale data, saturation, swept collisions, and route projection.

With the initial seed and example route, Balanced with both sensors completes in approximately 43.2 simulated seconds, with about 0.23 m RMS position-reference error and 0.34 m actual final error. It passes both intermediate points within 1 m while moving faster than 1 m/s, then settles at the final point. The tested combinations of P and D at 0.8 and 1.2 also arrive within 1.5 m at less than 0.3 m/s. Over the same initial 30 seconds, Balanced has more than three times less RMS error than both open loop and Oscillating. These are checks on this configured model, not guarantees for arbitrary routes and settings.

An optional browser check uses an installed Chrome, Edge, or Chromium with an isolated temporary profile and a localhost preview. No browser package is downloaded:

```sh
npm.cmd run check:control-browser
```

Set `CONTROL_TEST_BROWSER` to a browser executable when it is not found automatically. The script checks real page controls, a completed guided flight, collisions and reset, keyboard controls, mouse and touch waypoint dragging, individual removal, remove all, undo, invalid and cancelled edits, mobile layout, the approach trajectory, return navigation, browser history, reduced motion, global pause, resize pause, existing project navigation, storage failure, and browser exceptions. Pass `-- --screenshots=<directory>` to save review images. A restricted execution sandbox may prevent the browser renderer from responding; the check needs ordinary local browser execution permissions.

The build copies `learn-control/` into `dist/`; the packaging regression test checks that the route and simulator are present. No production dependencies were added. The original [implementation plan](learn-about-control-plan.md) records the design rationale and possible later work, including full 3D flight, range sensors, avoidance planning, and additional vehicle models.
