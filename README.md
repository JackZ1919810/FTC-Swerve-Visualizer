# Swerve Visualizer

Plan an FTC auto for a swerve drive in the browser: draw paths on this season's field, choose Pure Pursuit or PID for
every move, watch a simulated robot drive it, and export the Java file for NextFTC 1.x or 2. It is made for our
`FollowPath` and `PIDToPosition` commands. The layout follows the Pedro Pathing visualizer.

![The example auto on the BIOBUZZ field](docs/screenshot.jpg)

## Open it

**https://jackz1919810.github.io/FTC-Swerve-Visualizer/**

There is nothing to install. To use it without internet, for example at a competition, download this repository and open
`index.html` in a browser. It was tried in the engines of Chrome and Safari.

Autos are saved in your own browser only. **File > Save file** makes a file to back up or share. To open one, drop it on
the page.

## Plan an auto

1. **Robot** (top bar): enter your robot, or import your `DrivetrainConstants.java`. It fills in speeds, path presets,
   PID numbers and module positions. **Use for new autos** keeps this robot.
2. **Field and start**: click an empty spot to see the settings of the auto, and pick the field there. Drag the start
   (S) into place.
3. **Steps**: add them with the buttons below the list, or with these keys.

   | Step | Key | What it does | In the code |
   |---|---|---|---|
   | Path | P | Drives smoothly through several waypoints | `FollowPath` (Pure Pursuit) |
   | Move | T | Drives straight to one pose | `PIDToPosition` |
   | Action | A | Shooter, intake, arm: anything that isn't driving | an empty method for you |
   | Wait | W | Waits for a time, or until something is true | `Delay` or `WaitUntil` |

4. **Numbers**: select a step to set its speed preset or its own maximum speed, lookahead and accelerations, the heading
   at every waypoint, a timeout, its own PID numbers, and actions that run while it drives. Switching a path to PID
   makes one move out of every waypoint.
5. **Play** it with Space. The list of problems names what would go wrong: collisions, a start that breaks the rules,
   timeouts that cut a drive short, an auto over 30 seconds.
6. **Export Java**.

**Red / Blue** turns the whole auto to the other side of the field. Press `?` for all shortcuts.

## The exported file

It goes into your `autonomous` package. The driving is finished. Everything about your own subsystems is empty and
marked `TODO`:

```java
addComponents(
        new SubsystemComponent(
                drive
                // TODO: add your subsystems, for example: , shooter, intake
        ),
        BulkReadComponent.INSTANCE
);
```

```java
/** Shoot. Planned: 1.5 s. */
private Command shoot(double seconds) {
    // TODO: return your own command. The auto goes on when it ends
    return new Delay(seconds);
}
```

Until you fill them in, actions only wait for their planned time. So you can try the driving first.

The file uses `FollowPath`, `PIDToPosition`, `SwerveDrivetrain`, `DrivetrainConstants`, `Pose2d`, `Rotation2d` and
`PoseStorage`. If your project doesn't have them yet, use **Export Java > Download robot code**. That gives you all of
them with your robot's numbers, and a list of what is left to measure.

| | Checked with | How |
|---|---|---|
| NextFTC 1.x | 1.1.0 | The exported autos move a simulated robot exactly as the page shows, in every loop |
| NextFTC 2 (beta) | Ivy 1.1.1 | They stay close to the page: every command ends one loop later. The robot library itself was replaced by stand-ins, so try it on a robot before you rely on it |

## The simulation

The page runs the same math as the robot code, so it shows what your controllers really do with a path, overshoot
included. The robot itself is only a model with estimated numbers. [docs/SIMULATION.md](docs/SIMULATION.md) explains how
to match it to your robot. Always test on the field.

## Change this project

Plain HTML, CSS and JavaScript, without a build step or dependencies. Everything pushed to `main` is on the website a
minute later.

| Folder | What is in it |
|---|---|
| `js/core/` | Project file, robot code in JavaScript, simulation, checks, Java export and import |
| `js/fields/` | One file per season: [docs/ADDING-A-FIELD.md](docs/ADDING-A-FIELD.md) |
| `js/ui/` | Everything you see |
| `robot-code/` | The Java classes for **Download robot code**. Run `python3 tools/build-kit.py` after a change |
| `tests/` | See below |

`js/core/robot-code.js` is a copy of the Java controllers. When you change `FollowPath` or `PIDToPosition` on the robot,
change it there too. The tests tell you whether both still agree:

```bash
python3 tests/run.py
```

```bash
python3 tests/run.py --robot-code ../MyRobotProject/TeamCode/src/main/java
```

The second one drives the exported autos with the classes of your own project, which it only reads. The JavaScript part
runs on macOS as it is, elsewhere it needs Node.js (not tried yet). The Java part also needs a JDK (tried with 21) and a
robot project with NextFTC that was built on this computer before. What is missing is skipped.

## License and credits

[BSD 3-Clause Clear](LICENSE): you may use, change and share this project as long as you keep the license text with it.

The robot code started from [FTC-Legacy-Swerve](https://github.com/Petelax/FTC-Legacy-Swerve), and its kinematics are
based on [WPILib](https://github.com/wpilibsuite/allwpilib): [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
Field sizes are from the BIOBUZZ Competition Manual (TU14).
