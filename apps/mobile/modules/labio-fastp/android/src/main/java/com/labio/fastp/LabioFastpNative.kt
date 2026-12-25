package com.labio.fastp

object LabioFastpNative {
    init {
        System.loadLibrary("labio_fastp_jni")
    }

    external fun nativeVersion(): String
}
