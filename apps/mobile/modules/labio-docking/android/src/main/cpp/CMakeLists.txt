cmake_minimum_required(VERSION 3.22.1)

project(labio_docking)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS ON)

set(VINA_DIR
    "${CMAKE_CURRENT_SOURCE_DIR}/vina"
)

set(BOOST_DIR
    "/home/juan/LABIO-Mobile/modules/labio-docking/vendor/boost_1_86_0"
)

if(NOT EXISTS "${BOOST_DIR}/boost/optional.hpp")
    message(FATAL_ERROR
        "LABIO: Boost nao encontrado em ${BOOST_DIR}"
    )
endif()

message(STATUS "LABIO VINA_DIR=${VINA_DIR}")
message(STATUS "LABIO BOOST_DIR=${BOOST_DIR}")

set(VINA_SOURCES
    ${VINA_DIR}/ad4cache.cpp
    ${VINA_DIR}/cache.cpp
    ${VINA_DIR}/non_cache.cpp
    ${VINA_DIR}/conf_independent.cpp
    ${VINA_DIR}/coords.cpp
    ${VINA_DIR}/grid.cpp
    ${VINA_DIR}/szv_grid.cpp
    ${VINA_DIR}/model.cpp
    ${VINA_DIR}/monte_carlo.cpp
    ${VINA_DIR}/mutate.cpp
    ${VINA_DIR}/parallel_mc.cpp
    ${VINA_DIR}/parse_pdbqt.cpp
    ${VINA_DIR}/quasi_newton.cpp
    ${VINA_DIR}/quaternion.cpp
    ${VINA_DIR}/random.cpp
    ${VINA_DIR}/utils.cpp
    ${VINA_DIR}/vina.cpp
)

add_library(
    labio_docking
    SHARED

    labio_docking.cpp
    ${VINA_SOURCES}
)

target_include_directories(
    labio_docking
    PRIVATE

    "${VINA_DIR}"
    "${BOOST_DIR}"
)

target_compile_definitions(
    labio_docking
    PRIVATE
    VERSION="LABIO-Android-Vina"
)

find_library(
    log-lib
    log
)

target_link_libraries(
    labio_docking
    ${log-lib}
)

# Android 15+ devices may use a 16 KB memory page size. NDK r27 does not
# enable flexible page-size output by default, so keep the native module
# loadable on both 4 KB and 16 KB devices explicitly.
target_link_options(
    labio_docking
    PRIVATE
    "LINKER:-z,max-page-size=16384"
    "LINKER:-z,common-page-size=16384"
)
