cmake_minimum_required(VERSION 3.22.1)

project(labio_fastp LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(FASTP_ROOT ${CMAKE_CURRENT_LIST_DIR}/../../../../vendor/fastp)
set(HWY_ROOT ${CMAKE_CURRENT_LIST_DIR}/../../../../vendor/highway)
set(LIBDEFLATE_ROOT ${CMAKE_CURRENT_LIST_DIR}/../../../../vendor/libdeflate)
set(ISAL_ROOT ${CMAKE_CURRENT_LIST_DIR}/../../../../vendor/isa-l)

set(FASTP_SOURCES
    ${FASTP_ROOT}/src/adaptertrimmer.cpp
    ${FASTP_ROOT}/src/basecorrector.cpp
    ${FASTP_ROOT}/src/duplicate.cpp
    ${FASTP_ROOT}/src/evaluator.cpp
    ${FASTP_ROOT}/src/fastareader.cpp
    ${FASTP_ROOT}/src/fastqreader.cpp
    ${FASTP_ROOT}/src/filter.cpp
    ${FASTP_ROOT}/src/filterresult.cpp
    ${FASTP_ROOT}/src/htmlreporter.cpp
    ${FASTP_ROOT}/src/jsonreporter.cpp
    ${FASTP_ROOT}/src/matcher.cpp
    ${FASTP_ROOT}/src/nucleotidetree.cpp
    ${FASTP_ROOT}/src/options.cpp
    ${FASTP_ROOT}/src/overlapanalysis.cpp
    ${FASTP_ROOT}/src/peprocessor.cpp
    ${FASTP_ROOT}/src/polyx.cpp
    ${FASTP_ROOT}/src/processor.cpp
    ${FASTP_ROOT}/src/read.cpp
    ${FASTP_ROOT}/src/readpool.cpp
    ${FASTP_ROOT}/src/seprocessor.cpp
    ${FASTP_ROOT}/src/sequence.cpp
    ${FASTP_ROOT}/src/simd.cpp
    ${FASTP_ROOT}/src/stats.cpp
    ${FASTP_ROOT}/src/threadconfig.cpp
    ${FASTP_ROOT}/src/umiprocessor.cpp
    ${FASTP_ROOT}/src/unittest.cpp
    ${FASTP_ROOT}/src/writer.cpp
    ${FASTP_ROOT}/src/writerthread.cpp
)

add_library(
    labio_fastp_core
    STATIC
    ${FASTP_SOURCES}
)

target_compile_definitions(
    labio_fastp_core
    PRIVATE
    LABIO_ANDROID_EMBEDDED=1
)

target_include_directories(
    labio_fastp_core
    PRIVATE
    ${FASTP_ROOT}
    ${FASTP_ROOT}/src
    ${HWY_ROOT}
    ${LIBDEFLATE_ROOT}
    ${ISAL_ROOT}/build-android-arm64/build_include
)

add_library(hwy STATIC IMPORTED)
set_target_properties(
    hwy
    PROPERTIES
    IMPORTED_LOCATION
    ${HWY_ROOT}/build-android-arm64/libhwy.a
)

add_library(deflate STATIC IMPORTED)
set_target_properties(
    deflate
    PROPERTIES
    IMPORTED_LOCATION
    ${LIBDEFLATE_ROOT}/build-android-arm64/libdeflate.a
)

add_library(isal STATIC IMPORTED)
set_target_properties(
    isal
    PROPERTIES
    IMPORTED_LOCATION
    ${ISAL_ROOT}/build-android-arm64/libisal.a
)

find_library(log-lib log)

target_link_libraries(
    labio_fastp_core
    hwy
    deflate
    isal
    ${log-lib}
)


add_library(
    labio_fastp
    SHARED
    labio_fastp_jni.cpp
)

target_compile_definitions(
    labio_fastp
    PRIVATE
    LABIO_ANDROID_EMBEDDED=1
)

target_include_directories(
    labio_fastp
    PRIVATE
    ${FASTP_ROOT}
    ${FASTP_ROOT}/src
    ${HWY_ROOT}
    ${LIBDEFLATE_ROOT}
    ${ISAL_ROOT}/build-android-arm64/build_include
)

target_link_libraries(
    labio_fastp
    labio_fastp_core
    hwy
    deflate
    isal
    ${log-lib}
)

# Android 15+ devices may use a 16 KB memory page size. NDK r27 does not
# enable flexible page-size output by default, so keep the JNI library
# loadable on both 4 KB and 16 KB devices explicitly.
target_link_options(
    labio_fastp
    PRIVATE
    "LINKER:-z,max-page-size=16384"
    "LINKER:-z,common-page-size=16384"
)
