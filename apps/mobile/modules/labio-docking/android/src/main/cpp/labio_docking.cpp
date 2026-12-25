#include <jni.h>

#include <algorithm>

#include <chrono>
#include <exception>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

#include "vina/vina.h"

static std::string jstringToString(
    JNIEnv* env,
    jstring value
) {
    if (value == nullptr) {
        return {};
    }

    const char* chars =
        env->GetStringUTFChars(value, nullptr);

    if (chars == nullptr) {
        return {};
    }

    std::string result(chars);

    env->ReleaseStringUTFChars(
        value,
        chars
    );

    return result;
}

extern "C"
JNIEXPORT jstring JNICALL
Java_expo_modules_labiodocking_LabioDockingModule_nativeCppTest(
    JNIEnv* env,
    jobject
) {
    try {
        Vina vina(
            "vina",
            1,
            12345,
            0,
            false,
            nullptr
        );

        std::ostringstream out;

        out
            << "LABIO Vina OK"
            << " | cpu=1"
            << " | seed=" << vina.seed()
            << " | engine=AutoDock Vina";

        return env->NewStringUTF(
            out.str().c_str()
        );

    } catch (const std::exception& e) {
        std::string msg =
            std::string(
                "LABIO Vina ERROR | std::exception: "
            ) + e.what();

        return env->NewStringUTF(
            msg.c_str()
        );

    } catch (...) {
        return env->NewStringUTF(
            "LABIO Vina ERROR | unknown exception"
        );
    }
}

extern "C"
JNIEXPORT jstring JNICALL
Java_expo_modules_labiodocking_LabioDockingModule_nativeDockingTest(
    JNIEnv* env,
    jobject,
    jstring receptorPathValue,
    jstring ligandPathValue,
    jint cpuThreadsValue,
    jint exhaustivenessValue,
    jint numModesValue,
    jint maxEvalsValue
) {
    try {
        const std::string receptorPath =
            jstringToString(
                env,
                receptorPathValue
            );

        const std::string ligandPath =
            jstringToString(
                env,
                ligandPathValue
            );

        if (receptorPath.empty()) {
            return env->NewStringUTF(
                "LABIO DOCKING ERROR | receptor path vazio"
            );
        }

        if (ligandPath.empty()) {
            return env->NewStringUTF(
                "LABIO DOCKING ERROR | ligand path vazio"
            );
        }

        const int cpuThreads = std::max(
            1,
            static_cast<int>(cpuThreadsValue)
        );
        const int exhaustiveness = std::max(1, std::min(32, static_cast<int>(exhaustivenessValue)));
        const int numModes = std::max(1, std::min(20, static_cast<int>(numModesValue)));
        const int maxEvals = std::max(0, std::min(100000000, static_cast<int>(maxEvalsValue)));

        const auto startedAt =
            std::chrono::steady_clock::now();

        Vina vina(
            "vina",
            cpuThreads,
            12345,   // seed deterministica
            0,       // sem output verboso
            false,
            nullptr
        );

        vina.set_receptor(
            receptorPath
        );

        vina.set_ligand_from_file(
            ligandPath
        );

        vina.compute_vina_maps(
            15.190,
            53.903,
            16.917,
            20.000,
            20.000,
            20.000
        );

        vina.global_search(
            exhaustiveness,
            numModes,
            1.0,  // min RMSD
            maxEvals
        );

        const std::vector<std::vector<double>>
            energies =
                vina.get_poses_energies(
                    1,
                    3.0
                );

        const auto finishedAt =
            std::chrono::steady_clock::now();

        const auto elapsedMs =
            std::chrono::duration_cast<
                std::chrono::milliseconds
            >(
                finishedAt - startedAt
            ).count();

        std::ostringstream out;

        out
            << std::fixed
            << std::setprecision(6);

        out
            << "LABIO DOCKING OK"
            << " | engine=AutoDock Vina"
            << " | cpu=" << cpuThreads
            << " | seed=" << vina.seed()
            << " | exhaustiveness=" << exhaustiveness
            << " | max_evals=" << maxEvals
            << " | elapsed_ms=" << elapsedMs
            << " | poses=" << energies.size();

        if (!energies.empty()) {
            out << " | energies=[";

            const auto& firstPose =
                energies.front();

            for (
                std::size_t i = 0;
                i < firstPose.size();
                ++i
            ) {
                if (i > 0) {
                    out << ",";
                }

                out << firstPose[i];
            }

            out << "]";
        }

        return env->NewStringUTF(
            out.str().c_str()
        );

    } catch (const std::exception& e) {
        std::string msg =
            std::string(
                "LABIO DOCKING ERROR | std::exception: "
            ) + e.what();

        return env->NewStringUTF(
            msg.c_str()
        );

    } catch (...) {
        return env->NewStringUTF(
            "LABIO DOCKING ERROR | unknown exception"
        );
    }
}
