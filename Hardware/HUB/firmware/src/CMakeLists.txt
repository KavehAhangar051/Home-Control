file(GLOB_RECURSE app_sources
    "${CMAKE_CURRENT_SOURCE_DIR}/*.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/*.cpp"
)

idf_component_register(
    SRCS ${app_sources}
    INCLUDE_DIRS "." "../../../Shared" "../../../include"
)

target_compile_definitions(${COMPONENT_LIB} PRIVATE FMT_HEADER_ONLY=1)

if(IDF_VERSION_MAJOR VERSION_LESS 5)
    target_compile_options(${COMPONENT_LIB} PRIVATE
        $<$<COMPILE_LANGUAGE:CXX>:-std=gnu++14 -Wno-error=address -Wno-error=maybe-uninitialized>
    )
endif()
