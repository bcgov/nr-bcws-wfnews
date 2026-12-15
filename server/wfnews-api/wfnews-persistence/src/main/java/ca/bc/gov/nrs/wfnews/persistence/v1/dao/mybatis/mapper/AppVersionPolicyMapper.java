package ca.bc.gov.nrs.wfnews.persistence.v1.dao.mybatis.mapper;

import java.util.List;
import java.util.Map;

import ca.bc.gov.nrs.wfnews.persistence.v1.dto.AppVersionPolicyDto;

public interface AppVersionPolicyMapper {
	List<AppVersionPolicyDto> selectAll();
	AppVersionPolicyDto fetch(Map<String, Object> parameters);
	int insert(Map<String, Object> parameters);
	int update(Map<String, Object> parameters);
}
