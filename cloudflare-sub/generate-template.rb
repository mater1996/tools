require 'yaml'
require 'json'
require 'pathname'
root = Pathname.new(__dir__)
source = root.parent.join('xray-sub-server/template.yaml')
p = YAML.load_file(source.to_s)
nodes = p.fetch('proxies')
raise 'expected exactly one non-routable placeholder' unless nodes.length == 1 && nodes[0]['server'] == 'example.invalid' && nodes[0]['uuid'] == '00000000-0000-0000-0000-000000000000' && nodes[0]['servername'] == 'example.invalid' && nodes[0].fetch('reality-opts')['public-key'] == 'A' * 43 && nodes[0].fetch('reality-opts')['short-id'] == '00'
groups = p.fetch('proxy-groups')
raise 'unexpected template structure' unless groups.length == 28 && p.fetch('rules').length == 9732
names = nodes.map { |n| n.fetch('name') }
refs = 0
groups.each do |group|
  group.fetch('proxies').map! do |name|
    if names.include?(name)
      refs += 1
      '__NODES_LIST__'
    else
      name
    end
  end
end
raise 'unexpected number of node references' unless refs == 28
p['proxies'] = '__NODES_CONFIG__'
p['allow-lan'] = false
p.delete('external-controller')
text = "// Generated from the sanitized legacy template; see README.\nexport default " + JSON.generate(YAML.dump(p)) + ";\n"
text += "export const groupNames = #{JSON.generate(groups.map { |g| g['name'] })};\n"
root.join('template.mjs').write(text)
puts "generated sanitized template: #{groups.length} groups, #{p['rules'].length} rules, #{refs} references"
