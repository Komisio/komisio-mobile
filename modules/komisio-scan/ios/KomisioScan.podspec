Pod::Spec.new do |s|
  s.name = 'KomisioScan'
  s.version = '0.1.0'
  s.summary = 'Local garment indexing for Komisio TestFlight'
  s.homepage = 'https://komisio.com'
  s.license = 'Proprietary'
  s.author = 'Inority'
  s.source = { :git => 'https://github.com/Komisio/komisio-mobile.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.frameworks = 'AVFoundation', 'UIKit', 'CoreGraphics'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
