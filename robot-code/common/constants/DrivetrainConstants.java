package org.firstinspires.ftc.teamcode.constants;

import com.acmerobotics.dashboard.config.Config;
import org.firstinspires.ftc.teamcode.util.Translation2d;

@Config
public class DrivetrainConstants {
    // Module locations (m)
    public static final double WHEEL_BASE_METERS = 0.2286; // 9 in
    public static final double TRACK_WIDTH_METERS = 0.2286; // 9 in

    public static final Translation2d LEFT_FRONT_LOCATION = new Translation2d(WHEEL_BASE_METERS / 2.0, TRACK_WIDTH_METERS / 2.0);
    public static final Translation2d RIGHT_FRONT_LOCATION = new Translation2d(WHEEL_BASE_METERS / 2.0, -TRACK_WIDTH_METERS / 2.0);
    public static final Translation2d LEFT_REAR_LOCATION = new Translation2d(-WHEEL_BASE_METERS / 2.0, TRACK_WIDTH_METERS / 2.0);
    public static final Translation2d RIGHT_REAR_LOCATION = new Translation2d(-WHEEL_BASE_METERS / 2.0, -TRACK_WIDTH_METERS / 2.0);

    // Limits
    public static final double MAX_SPEED_MPS = 2.033; // 6.67 ft/s
    public static final double MAX_ANGULAR_VELOCITY_RAD_PER_SEC = MAX_SPEED_MPS / Math.hypot(WHEEL_BASE_METERS / 2.0, TRACK_WIDTH_METERS / 2.0);

    // Encoder offsets (rad)
    // TODO: measure yours: what each encoder reads (voltage / max voltage * 2 * pi) with its wheel straight ahead
    public static double LEFT_FRONT_OFFSET = 0.0;
    public static double RIGHT_FRONT_OFFSET = 0.0;
    public static double LEFT_REAR_OFFSET = 0.0;
    public static double RIGHT_REAR_OFFSET = 0.0;

    // OTOS position from the robot's center (in)
    // TODO: measure yours
    public static double OTOS_FORWARD_IN = 0.0;
    public static double OTOS_LEFT_IN = 0.0;

    // Default steering PID
    public static double STEER_P = 0.4;
    public static double STEER_I = 0.0;
    public static double STEER_D = 0.01;

    // Per-module steering PID
    public static double LF_STEER_P = 0.4;
    public static double LF_STEER_I = 0.0;
    public static double LF_STEER_D = 0.01;
    public static double RF_STEER_P = 0.4;
    public static double RF_STEER_I = 0.0;
    public static double RF_STEER_D = 0.01;
    public static double LR_STEER_P = 0.4;
    public static double LR_STEER_I = 0.0;
    public static double LR_STEER_D = 0.01;
    public static double RR_STEER_P = 0.4;
    public static double RR_STEER_I = 0.0;
    public static double RR_STEER_D = 0.01;

    // "Settled" thresholds (OTOS)
    public static double SETTLE_SPEED = 0.05;      // m/s
    public static double SETTLE_TURN_RATE = 0.1;   // rad/s

    // FollowPath defaults (m, s, rad)
    public static double PATH_LOOKAHEAD = 0.25;  // m
    public static double PATH_MAX_SPEED = 0.5;   // m/s
    public static double PATH_MAX_ACCEL = 1.0;   // m/s^2, along the path
    public static double PATH_TURN_ACCEL = 2.0;  // m/s^2, sideways (corners); ~2x PATH_MAX_ACCEL
    public static double PATH_HANDOFF   = 0.10;  // m: final PID takes over

    // Per-path presets: (max speed m/s, lookahead m, max accel m/s^2, turn accel m/s^2)
    public static PathConstraints PATH_MEDIUM = new PathConstraints(1.5, 0.40, 1.5, 5.0);
    public static PathConstraints PATH_SLOW = new PathConstraints(0.5, 0.25, 1.0, 2.0);
    public static PathConstraints PATH_FAST = new PathConstraints(1.7, 0.50, 2.2, 6.0);
    public static PathConstraints PATH_MAX = new PathConstraints(2.0, 0.55, 3.0, 7.0);

    // Loop speed. Each hub write (setPower) costs about 1-3 ms, so skip the ones that change nothing.
    // Compare with "Loop (ms)" in telemetry / Dashboard; 0 = send on any change (old behavior)
    public static double DRIVE_WRITE_TOLERANCE = 0.005;   // drive motor power change to send (0.005 ~ 1 cm/s)
    public static double STEER_WRITE_TOLERANCE = 0.005;   // steering servo power change to send (~0.7 deg of error at P 0.4)
    public static double DASHBOARD_PERIOD_MS = 50;        // drivetrain Dashboard packet; 0 = every loop (AdvantageScope logging)
    public static double TELEMETRY_PERIOD_MS = 100;       // TeleOp telemetry; the Driver Station only shows it every 250 ms
    // OTOS I2C at 400 kHz instead of 100 kHz: the pose read takes about half as long. Applied at INIT;
    // false puts the bus back to 100 kHz. Turn off if the pose starts jumping or reading 0
    public static boolean OTOS_FAST_I2C = true;

    public static final DrivetrainPIDConstants autoPIDConstants = new DrivetrainPIDConstants(
            new PIDCoefficients(6.5, 0.0, 0.3), // translation
            new PIDCoefficients(7.0, 0.0, 0.2), // rotation
            new Tolerances(0.03, 0.01), // m, m/s
            new Tolerances(Math.toRadians(3.0), 0.01)
    );

    public final static class PIDCoefficients {
        public final double kP;
        public final double kI;
        public final double kD;

        public PIDCoefficients(double kP, double kI, double kD) {
            this.kP = kP;
            this.kI = kI;
            this.kD = kD;
        }
    }

    /** FollowPath limits. Not final: Dashboard-tunable. */
    public static class PathConstraints {
        public double maxSpeed;    // m/s
        public double lookahead;   // m
        public double maxAccel;    // m/s^2, along the path
        public double turnAccel;   // m/s^2, corners

        public PathConstraints(double maxSpeed, double lookahead, double maxAccel, double turnAccel) {
            this.maxSpeed = maxSpeed;
            this.lookahead = lookahead;
            this.maxAccel = maxAccel;
            this.turnAccel = turnAccel;
        }
    }

    public final static class Tolerances {
        public final double position;
        public final double velocity;

        public Tolerances(double position, double velocity) {
            this.position = position;
            this.velocity = velocity;
        }
    }

    public final static class DrivetrainPIDConstants {
        public final PIDCoefficients translationCoefficients;
        public final PIDCoefficients rotationCoefficients;
        public final Tolerances translationTolerances;
        public final Tolerances rotationTolerances;

        public DrivetrainPIDConstants(
                PIDCoefficients translationCoefficients,
                PIDCoefficients rotationCoefficients,
                Tolerances translationTolerances,
                Tolerances rotationTolerances) {
            this.translationCoefficients = translationCoefficients;
            this.rotationCoefficients = rotationCoefficients;
            this.translationTolerances = translationTolerances;
            this.rotationTolerances = rotationTolerances;
        }
    }

}
