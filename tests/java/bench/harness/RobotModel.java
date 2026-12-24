package harness;

import java.util.Map;

/** RobotModel of js/core/simulator.js, line by line, with the hardware the robot code reads and writes. */
final class RobotModel {
    private static final double IN = 0.0254;
    private static final double PHYSICS_STEP = 0.005;
    private static final double SCRUB_TIME = 0.02;
    private static final double SERVO_TIME = 0.04;

    private final double[][] locations;
    private final double maxSpeed, response, grip, steerSpeed, steerFullPower, halfLength, halfWidth, inertia, half;
    double x, y, heading, vx, vy, omega;
    final double[] angles = new double[4];
    final double[] drive = new double[4];
    final double[] steer = new double[4];
    private final double[] turning = new double[4];

    RobotModel(Map<String, Double> p) {
        double hx = p.get("wheelBase") * IN / 2;
        double hy = p.get("trackWidth") * IN / 2;
        locations = new double[][] {{hx, hy}, {hx, -hy}, {-hx, hy}, {-hx, -hy}};
        maxSpeed = p.get("maxSpeed");
        response = p.get("driveResponse");
        grip = p.get("grip");
        steerSpeed = p.get("steerSpeed") * (Math.PI / 180);
        steerFullPower = p.get("steerFullPower");
        halfLength = p.get("length") * IN / 2;
        halfWidth = p.get("width") * IN / 2;
        inertia = (halfLength * halfLength + halfWidth * halfWidth) / 3;
        half = p.get("fieldSize") / 2 * IN;
    }

    static double clamp(double value, double low, double high) { return Math.max(low, Math.min(high, value)); }

    void step(double seconds) {
        int n = (int) Math.ceil(seconds / PHYSICS_STEP - 1e-9);
        for (int i = 0; i < n; i++) substep(seconds / n);
    }

    private void substep(double h) {
        double c = Math.cos(heading);
        double s = Math.sin(heading);
        double forward = vx * c + vy * s;
        double left = -vx * s + vy * c;
        double tireLimit = grip / 4;

        double fx = 0;
        double fy = 0;
        double torque = 0;
        for (int i = 0; i < 4; i++) {
            turning[i] += (clamp(steer[i] / steerFullPower, -1, 1) * steerSpeed - turning[i]) * (1 - Math.exp(-h / SERVO_TIME));
            angles[i] += turning[i] * h;
            double cw = Math.cos(angles[i]);
            double sw = Math.sin(angles[i]);
            double rx = locations[i][0];
            double ry = locations[i][1];
            double wx = forward - omega * ry;
            double wy = left + omega * rx;
            double rolling = wx * cw + wy * sw;
            double sliding = -wx * sw + wy * cw;

            double along = (clamp(drive[i], -1, 1) * maxSpeed - rolling) / response / 4;
            double across = -sliding / SCRUB_TIME / 4;
            double force = Math.hypot(along, across);
            if (force > tireLimit) {
                along *= tireLimit / force;
                across *= tireLimit / force;
            }
            double wheelX = along * cw - across * sw;
            double wheelY = along * sw + across * cw;
            fx += wheelX;
            fy += wheelY;
            torque += rx * wheelY - ry * wheelX;
        }

        vx += (fx * c - fy * s) * h;
        vy += (fx * s + fy * c) * h;
        omega += torque / inertia * h;
        x += vx * h;
        y += vy * h;
        heading += omega * h;
        hitWalls();
    }

    private void hitWalls() {
        double c = Math.abs(Math.cos(heading));
        double s = Math.abs(Math.sin(heading));
        double roomX = Math.max(0, half - (halfLength * c + halfWidth * s));
        double roomY = Math.max(0, half - (halfLength * s + halfWidth * c));
        if (Math.abs(x) > roomX) {
            x = Math.signum(x) * roomX;
            if (vx * x > 0) vx = 0;
        }
        if (Math.abs(y) > roomY) {
            y = Math.signum(y) * roomY;
            if (vy * y > 0) vy = 0;
        }
    }
}
