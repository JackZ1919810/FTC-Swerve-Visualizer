/*
 * The robot code an exported auto needs, as files to download: robot-code/ with the team's package name and with the
 * numbers of the Robot dialog in DrivetrainConstants.java.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { IN, num } = SV.util;

  const PACKAGE = 'org.firstinspires.ftc.teamcode';
  const { double } = SV.javaExport;

  /** Changes the numbers in the text of DrivetrainConstants.java. Everything else stays as it is. */
  function withRobot(java, robot) {
    let text = java;
    const replace = (pattern, by) => {
      if (!pattern.test(text)) throw new Error(`DrivetrainConstants.java has changed: ${pattern}`);
      text = text.replace(pattern, by);
    };
    const set = (name, value, note) => replace(new RegExp(`(\\bdouble ${name}\\s*= )[^;]+;(?: *// [\\d.]+ (?:in|ft/s)$)?`, 'm'),
      (_, start) => `${start}${double(value)};${note ? ` // ${note}` : ''}`);

    set('WHEEL_BASE_METERS', robot.wheelBase * IN, `${num(robot.wheelBase)} in`);
    set('TRACK_WIDTH_METERS', robot.trackWidth * IN, `${num(robot.trackWidth)} in`);
    set('MAX_SPEED_MPS', robot.maxSpeed, `${num(robot.maxSpeed / IN / 12, 2)} ft/s`);
    for (const k of ['P', 'I', 'D']) for (const module of ['', 'LF_', 'RF_', 'LR_', 'RR_']) set(`${module}STEER_${k}`, robot.steer[`k${k}`]);
    set('SETTLE_SPEED', robot.settleSpeed);
    set('SETTLE_TURN_RATE', robot.settleTurnRate);
    set('PATH_LOOKAHEAD', robot.defaults.lookahead);
    set('PATH_MAX_SPEED', robot.defaults.maxSpeed);
    set('PATH_MAX_ACCEL', robot.defaults.maxAccel);
    set('PATH_TURN_ACCEL', robot.defaults.turnAccel);
    set('PATH_HANDOFF', robot.handoff);

    const presets = robot.presets.map((p) => `    public static PathConstraints ${p.id} = new PathConstraints(`
      + `${[p.maxSpeed, p.lookahead, p.maxAccel, p.turnAccel].map(double).join(', ')});\n`).join('');
    replace(/(?: *public static PathConstraints \w+ = new PathConstraints\([^;]*;[^\n]*\n)+/, () => presets);

    const { translation: t, rotation: r } = robot.gains;
    const pid = (g) => `new PIDCoefficients(${double(g.kP)}, ${double(g.kI)}, ${double(g.kD)})`;
    replace(/( autoPIDConstants = new DrivetrainPIDConstants\(\n)[^;]*;/, (_, start) => `${start}`
      + `            ${pid(t)}, // translation\n            ${pid(r)}, // rotation\n`
      + `            new Tolerances(${double(t.tolerance)}, 0.01), // m, m/s\n`
      + `            new Tolerances(Math.toRadians(${double(r.tolerance)}), 0.01)\n    );`);
    return text;
  }

  /** The versions this code was checked with. NextFTC 2 brings its own version of EJML. */
  const DEPENDENCIES = {
    v1: ['dev.nextftc:ftc:1.1.0', 'org.ejml:ejml-simple:0.45.1', 'com.acmerobotics.dashboard:dashboard:0.4.16'],
    v2: ['dev.nextftc.v2:robot:0.4.0', 'org.ejml:ejml-simple:0.41', 'com.acmerobotics.dashboard:dashboard:0.4.16'],
  };

  function readme(project) {
    const v2 = project.code.library === 'v2';
    return `Swerve robot code for NextFTC ${v2 ? '2' : '1.x'}
${'='.repeat(v2 ? 31 : 33)}

Autos from Swerve Visualizer use these classes. You need them once per robot.

1. Copy the TeamCode folder into your project. If you already have some of these classes, compare first: your own
   DrivetrainConstants.java has your measured encoder offsets, so keep them.
2. In TeamCode/build.gradle or build.dependencies.gradle:

repositories {
    maven { url = "https://repo.dairy.foundation/releases" }
    maven { url = "https://maven.brott.dev/" }   // FTC Dashboard
}
dependencies {
${DEPENDENCIES[project.code.library].map((d) => `    implementation '${d}'`).join('\n')}
}

3. Names in the robot configuration (in SwerveDrivetrain.initialize):
     drive motors       motorLF, motorRF, motorLR, motorRR
     steering servos    servoLF, servoRF, servoLR, servoRR (continuous rotation)
     analog encoders    encoderLF, encoderRF, encoderLR, encoderRR
     odometry           otos (SparkFun OTOS)
4. Search for TODO in DrivetrainConstants.java and measure the encoder offsets and the OTOS position.
5. Try it on blocks first, then slowly on the field.

You may use and change this code. Keep LICENSE.txt and THIRD-PARTY-NOTICES.md with it when you pass it on.
${v2 ? '\nNextFTC 2 is still a beta. It cannot be in the same project as NextFTC 1.x.\n' : ''}`;
  }

  /** Every file for the zip: [{path, text}] */
  function files(project) {
    const { codePackage, robotClass, library } = project.code;
    const folder = SV.javaExport.folderOf(codePackage);
    const java = { ...SV.kitData.common, ...SV.kitData[library] };
    if (java['Robot.java']) {
      const text = java['Robot.java'].replace(/\bclass Robot\b/, `class ${robotClass}`);
      delete java['Robot.java'];
      java[`${robotClass}.java`] = text;
    }
    const out = Object.keys(java).sort().map((path) => {
      const text = path === 'constants/DrivetrainConstants.java' ? withRobot(java[path], project.robot) : java[path];
      return { path: `${folder}/${path}`, text: text.split(PACKAGE).join(codePackage) };
    });
    return [
      { path: 'README.txt', text: readme(project) },
      { path: 'LICENSE.txt', text: SV.kitData.license },
      { path: 'THIRD-PARTY-NOTICES.md', text: SV.kitData.notices },
      ...out,
    ];
  }

  SV.kit = { files, withRobot };
})(typeof window !== 'undefined' ? window : globalThis);
