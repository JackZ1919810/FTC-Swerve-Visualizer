package harness;

import com.qualcomm.hardware.sparkfun.SparkFunOTOS;
import com.qualcomm.robotcore.hardware.AnalogInput;
import com.qualcomm.robotcore.hardware.CRServoImplEx;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import java.util.Map;

/** The motors, servos, encoders and odometry of the robot code, connected to the RobotModel. */
final class Devices {
    private static final String[] MODULES = {"LF", "RF", "LR", "RR"};

    private Devices() {}

    /** offsets: the encoder offsets in DrivetrainConstants, so that the wheels start straight. */
    static void connect(RobotModel robot, double[] offsets, Map<String, Object> map) {
        for (int i = 0; i < 4; i++) {
            map.put("motor" + MODULES[i], new Motor(robot, i));
            map.put("servo" + MODULES[i], new Servo(robot, i));
            map.put("encoder" + MODULES[i], new Encoder(robot, i, offsets[i]));
        }
        map.put("otos", new Otos(robot));
    }

    private static final class Motor implements DcMotorEx {
        private final RobotModel robot;
        private final int i;

        Motor(RobotModel robot, int i) {
            this.robot = robot;
            this.i = i;
        }

        @Override public void setPower(double power) { robot.drive[i] = power; }
        @Override public double getPower() { return robot.drive[i]; }
        @Override public void setDirection(Direction direction) {}
        @Override public void setMode(RunMode mode) {}
        @Override public void setZeroPowerBehavior(ZeroPowerBehavior behavior) {}
    }

    private static final class Servo extends CRServoImplEx {
        private final RobotModel robot;
        private final int i;

        Servo(RobotModel robot, int i) {
            this.robot = robot;
            this.i = i;
        }

        @Override public void setPower(double power) { robot.steer[i] = power; }
    }

    private static final class Encoder extends AnalogInput {
        private final RobotModel robot;
        private final int i;
        private final double offset;

        Encoder(RobotModel robot, int i, double offset) {
            this.robot = robot;
            this.i = i;
            this.offset = offset;
        }

        @Override public double getVoltage() { return robot.angles[i] + offset; }
        @Override public double getMaxVoltage() { return 2 * Math.PI; }
    }

    private static final class Otos extends SparkFunOTOS {
        private final RobotModel robot;

        Otos(RobotModel robot) { this.robot = robot; }

        @Override
        public void setPosition(Pose2D pose) {
            robot.x = pose.x;
            robot.y = pose.y;
            robot.heading = pose.h;
        }

        @Override
        public void getPosVelAcc(Pose2D position, Pose2D velocity, Pose2D acceleration) {
            position.x = robot.x;
            position.y = robot.y;
            position.h = robot.heading;
            velocity.x = robot.vx;
            velocity.y = robot.vy;
            velocity.h = robot.omega;
        }
    }
}
