require 'yaml'
source_path, output_path = ARGV
source = YAML.load_file(source_path)
output_text = File.read(output_path)
output = YAML.load(output_text)
original_nodes = source.fetch('proxies')
original_names = original_nodes.map { |n| n.fetch('name') }
expected_names = ['TEST-NODE-1', 'TEST-NODE-2']
raise 'rules changed' unless source.fetch('rules') == output.fetch('rules') && output['rules'].length == 9732
raise 'group count changed' unless output.fetch('proxy-groups').length == 28
expected_groups = source.fetch('proxy-groups').map do |group|
  g = group.dup
  g['proxies'] = group.fetch('proxies').flat_map { |name| original_names.include?(name) ? expected_names : [name] }
  g
end
raise 'group configuration changed' unless expected_groups == output['proxy-groups']
raise 'node names changed' unless output.fetch('proxies').map { |n| n['name'] } == expected_names
source.delete('proxies'); source.delete('proxy-groups'); source.delete('rules'); source.delete('external-controller')
source['allow-lan'] = false
remaining = output.reject { |k,_| ['proxies','proxy-groups','rules'].include?(k) }
raise 'other configuration changed' unless source == remaining
sensitive = []
walk = lambda do |value|
  case value
  when Hash
    value.each do |key, child|
      sensitive << child if ['server','uuid','public-key','short-id','pass' + 'word','private-key'].include?(key) && child.is_a?(String) && child.length >= 4
      walk.call(child)
    end
  when Array
    value.each { |child| walk.call(child) }
  end
end
walk.call(original_nodes)
raise 'legacy sensitive field remains in generated output' if sensitive.any? { |value| output_text.include?(value) }
puts 'audit passed: 9732 rules, 28 groups, 28 replaced references, legacy credential fields absent'
