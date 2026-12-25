#include <jni.h>

#include <algorithm>
#include <exception>
#include <fstream>
#include <mutex>
#include <sstream>
#include <stdexcept>
#include <string>

#include "options.h"
#include "processor.h"

std::string command;
std::mutex logmtx;

namespace {

std::string jstringToString(
    JNIEnv* env,
    jstring value
) {
    if (value == nullptr) {
        return "";
    }

    const char* chars =
        env->GetStringUTFChars(
            value,
            nullptr
        );

    if (chars == nullptr) {
        throw std::runtime_error(
            "Failed to read Java string"
        );
    }

    std::string result(chars);

    env->ReleaseStringUTFChars(
        value,
        chars
    );

    return result;
}

std::string escapeJson(
    const std::string& value
) {
    std::ostringstream out;

    for (char c : value) {
        switch (c) {
            case '\\':
                out << "\\\\";
                break;
            case '"':
                out << "\\\"";
                break;
            case '\n':
                out << "\\n";
                break;
            case '\r':
                out << "\\r";
                break;
            case '\t':
                out << "\\t";
                break;
            default:
                out << c;
                break;
        }
    }

    return out.str();
}

bool fileExists(
    const std::string& path
) {
    std::ifstream file(
        path,
        std::ios::binary
    );

    return file.good();
}

}

extern "C"
JNIEXPORT jstring JNICALL
Java_expo_modules_labiofastp_LabioFastpModule_nativeVersion(
    JNIEnv* env,
    jobject
) {
    try {
        return env->NewStringUTF(
            "LABIO fastp ARM64 OK"
        );

    } catch (const std::exception& e) {
        std::string msg =
            std::string(
                "LABIO fastp ERROR | std::exception: "
            ) + e.what();

        return env->NewStringUTF(
            msg.c_str()
        );

    } catch (...) {
        return env->NewStringUTF(
            "LABIO fastp ERROR | unknown exception"
        );
    }
}

extern "C"
JNIEXPORT jstring JNICALL
Java_expo_modules_labiofastp_LabioFastpModule_nativeRunFastpTask(
    JNIEnv* env,
    jobject,
    jstring input1Value,
    jstring input2Value,
    jstring output1Value,
    jstring output2Value,
    jstring jsonValue,
    jstring htmlValue,
    jint threadsValue
) {
    try {
        const std::string input1 =
            jstringToString(
                env,
                input1Value
            );

        const std::string input2 =
            jstringToString(
                env,
                input2Value
            );

        const std::string output1 =
            jstringToString(
                env,
                output1Value
            );

        const std::string output2 =
            jstringToString(
                env,
                output2Value
            );

        const std::string jsonPath =
            jstringToString(
                env,
                jsonValue
            );

        const std::string htmlPath =
            jstringToString(
                env,
                htmlValue
            );

        if (input1.empty()) {
            throw std::runtime_error(
                "input1 is required"
            );
        }

        if (output1.empty()) {
            throw std::runtime_error(
                "output1 is required"
            );
        }

        if (jsonPath.empty()) {
            throw std::runtime_error(
                "json report path is required"
            );
        }

        if (!input2.empty() &&
            output2.empty()) {
            throw std::runtime_error(
                "output2 is required for paired-end input"
            );
        }

        if (input2.empty() &&
            !output2.empty()) {
            throw std::runtime_error(
                "input2 is required when output2 is specified"
            );
        }

        Options opt;

        // Match fastp CLI default:
        // --average_qual defaults to 0 (disabled).
        // fastp's QualityFilteringOptions constructor does not
        // initialize avgQualReq, so embedded use must set it.
        opt.qualfilter.avgQualReq = 0;

        opt.in1 = input1;
        opt.in2 = input2;
        opt.out1 = output1;
        opt.out2 = output2;
        opt.jsonFile = jsonPath;
        opt.htmlFile = htmlPath;

        opt.thread = std::max(
            1,
            std::min(
                8,
                static_cast<int>(
                    threadsValue
                )
            )
        );

        opt.validate();

        Processor processor(&opt);

        const bool processed =
            processor.process();

        if (!processed) {
            throw std::runtime_error(
                "fastp processor returned false"
            );
        }

        if (!fileExists(output1)) {
            throw std::runtime_error(
                "fastp did not create output1"
            );
        }

        if (!fileExists(jsonPath)) {
            throw std::runtime_error(
                "fastp did not create JSON report"
            );
        }

        if (!input2.empty() &&
            !fileExists(output2)) {
            throw std::runtime_error(
                "fastp did not create output2"
            );
        }

        std::ostringstream result;

        result
            << "{"
            << "\"ok\":true,"
            << "\"engine\":\"fastp\","
            << "\"paired\":"
            << (
                input2.empty()
                    ? "false"
                    : "true"
            )
            << ","
            << "\"threads\":"
            << opt.thread
            << ","
            << "\"input1\":\""
            << escapeJson(input1)
            << "\","
            << "\"input2\":\""
            << escapeJson(input2)
            << "\","
            << "\"output1\":\""
            << escapeJson(output1)
            << "\","
            << "\"output2\":\""
            << escapeJson(output2)
            << "\","
            << "\"json\":\""
            << escapeJson(jsonPath)
            << "\","
            << "\"html\":\""
            << escapeJson(htmlPath)
            << "\""
            << "}";

        return env->NewStringUTF(
            result.str().c_str()
        );

    } catch (const std::exception& e) {
        std::ostringstream result;

        result
            << "{"
            << "\"ok\":false,"
            << "\"engine\":\"fastp\","
            << "\"error\":\""
            << escapeJson(e.what())
            << "\""
            << "}";

        return env->NewStringUTF(
            result.str().c_str()
        );

    } catch (...) {
        return env->NewStringUTF(
            "{\"ok\":false,"
            "\"engine\":\"fastp\","
            "\"error\":\"unknown native exception\"}"
        );
    }
}
