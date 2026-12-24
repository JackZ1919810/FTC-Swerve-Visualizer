package com.qualcomm.hardware.sparkfun;

import com.qualcomm.robotcore.hardware.I2cDeviceSynchSimple;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

public class SparkFunOTOS {
    public static class Pose2D {
        public double x;
        public double y;
        public double h;

        public Pose2D() {}

        public Pose2D(double x, double y, double h) {
            this.x = x;
            this.y = y;
            this.h = h;
        }
    }

    public I2cDeviceSynchSimple getDeviceClient() { return new I2cDeviceSynchSimple() {}; }
    public void setLinearUnit(DistanceUnit unit) {}
    public void setAngularUnit(AngleUnit unit) {}
    public void setOffset(Pose2D offset) {}
    public void setLinearScalar(double scalar) {}
    public void setAngularScalar(double scalar) {}
    public void calibrateImu() {}
    public void resetTracking() {}
    public void setPosition(Pose2D pose) {}
    public void getPosVelAcc(Pose2D position, Pose2D velocity, Pose2D acceleration) {}
}
