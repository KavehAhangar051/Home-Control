cmake_minimum_required(VERSION 3.16.0)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(AchaemenidIoTNode)

# Under hybrid `arduino, espidf` Core v3/v4 builds (IDF >= 5), replace the stock
# Arduino Network, WiFi, and NetworkClientSecure sources inside
# __idf_framework-arduinoespressif32 with the optimized vendored copies under include/.
if(IDF_VERSION_MAJOR GREATER_EQUAL 5 AND TARGET __idf_framework-arduinoespressif32)
  set(_hub_inc "${CMAKE_CURRENT_LIST_DIR}/include")
  set(_net_dir "${_hub_inc}/NetworkCore")
  set(_wifi_dir "${_hub_inc}/WiFi")
  set(_tls_dir "${_hub_inc}/NetworkClientSecure")

  get_target_property(_ard_srcs __idf_framework-arduinoespressif32 SOURCES)
  set(_new_ard_srcs "")
  foreach(_src IN LISTS _ard_srcs)
    if(_src MATCHES "(^|/)libraries/Network/src/([^/]+)$" AND EXISTS "${_net_dir}/${CMAKE_MATCH_2}")
      list(APPEND _new_ard_srcs "${_net_dir}/${CMAKE_MATCH_2}")
    elseif(_src MATCHES "(^|/)libraries/WiFi/src/([^/]+)$" AND EXISTS "${_wifi_dir}/${CMAKE_MATCH_2}")
      list(APPEND _new_ard_srcs "${_wifi_dir}/${CMAKE_MATCH_2}")
    elseif(_src MATCHES "(^|/)libraries/NetworkClientSecure/src/([^/]+)$" AND EXISTS "${_tls_dir}/${CMAKE_MATCH_2}")
      list(APPEND _new_ard_srcs "${_tls_dir}/${CMAKE_MATCH_2}")
    else()
      list(APPEND _new_ard_srcs "${_src}")
    endif()
  endforeach()
  set_target_properties(__idf_framework-arduinoespressif32 PROPERTIES SOURCES "${_new_ard_srcs}")
  target_include_directories(__idf_framework-arduinoespressif32 BEFORE PUBLIC
    "${_wifi_dir}"
    "${_net_dir}"
    "${_tls_dir}"
    "${_hub_inc}"
  )
  message(STATUS "[Achaemenid] Overrode Arduino Network, WiFi, and NetworkClientSecure with vendored include/ copies")
endif()
